/**
 * Autenticación de usuario único (ARCHITECTURE §6.4).
 *
 * Contraseña con scrypt, sesión en cookie `flux_session` con renovación
 * deslizante, límite de intentos por IP y cabecera `X-Flux: 1` obligatoria en
 * todo lo que modifica.
 */
import { randomUUID } from "node:crypto";

import { lt, sql } from "drizzle-orm";

import type { FluxServerDb } from "./db";
import { schema } from "./db";
import { env } from "./env";
import { log } from "./logger";
import { verifyPassword } from "./password";

export const SESSION_COOKIE = "flux_session";
export const CSRF_HEADER = "x-flux";

const DAY_MS = 86_400_000;
/** Si quedan menos de 30 días, la sesión se extiende sola. */
const SLIDING_THRESHOLD_MS = 30 * DAY_MS;

const ATTEMPT_WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

type Attempt = { count: number; firstAt: number; blockedUntil: number };
const attempts = new Map<string, Attempt>();

/** Solo para los tests: olvida el historial de intentos. */
export function resetRateLimit(): void {
  attempts.clear();
}

export type LoginOutcome =
  | { ok: true; sessionId: string; expiresAt: number }
  | { ok: false; reason: "bad-password" | "rate-limited"; retryAfterMs?: number };

export async function login(
  database: FluxServerDb,
  params: { password: string; ip: string; userAgent?: string | null; now?: number },
): Promise<LoginOutcome> {
  const now = params.now ?? Date.now();
  const limited = checkRateLimit(params.ip, now);
  if (limited) return limited;

  const configuration = env();
  const stored = configuration.FLUX_PASSWORD_HASH.trim();
  const ok = stored
    ? await verifyPassword(params.password, stored)
    : !configuration.isProduction && params.password === "dev";

  if (!stored && !configuration.isProduction) {
    log.warn("Sin FLUX_PASSWORD_HASH: se acepta la contraseña 'dev' (solo desarrollo)");
  }

  recordAttempt(database, params.ip, ok, now);

  if (!ok) {
    registerFailure(params.ip, now);
    log.warn("Intento de inicio de sesión fallido", { ip: params.ip });
    return { ok: false, reason: "bad-password" };
  }

  attempts.delete(params.ip);
  const session = createSession(database, { userAgent: params.userAgent ?? null, now });
  log.info("Sesión iniciada", { ip: params.ip });
  return { ok: true, sessionId: session.id, expiresAt: session.expiresAt };
}

function checkRateLimit(ip: string, now: number): LoginOutcome | null {
  const attempt = attempts.get(ip);
  if (!attempt) return null;
  if (attempt.blockedUntil > now) {
    return { ok: false, reason: "rate-limited", retryAfterMs: attempt.blockedUntil - now };
  }
  if (now - attempt.firstAt > ATTEMPT_WINDOW_MS) {
    attempts.delete(ip);
  }
  return null;
}

function registerFailure(ip: string, now: number): void {
  const attempt = attempts.get(ip) ?? { count: 0, firstAt: now, blockedUntil: 0 };
  attempt.count += 1;
  if (attempt.count >= MAX_ATTEMPTS) {
    // Espera exponencial a partir del quinto intento: 15 min, 30, 60…
    const extra = attempt.count - MAX_ATTEMPTS;
    attempt.blockedUntil = now + ATTEMPT_WINDOW_MS * 2 ** extra;
  }
  attempts.set(ip, attempt);
}

function recordAttempt(database: FluxServerDb, ip: string, ok: boolean, now: number): void {
  database
    .insert(schema.loginAttempts)
    .values({ id: randomUUID(), at: now, ip, ok: ok ? 1 : 0 })
    .run();
}

export function createSession(
  database: FluxServerDb,
  params: { userAgent?: string | null; now?: number } = {},
): { id: string; expiresAt: number } {
  const now = params.now ?? Date.now();
  const expiresAt = now + env().FLUX_SESSION_DAYS * DAY_MS;
  const id = randomUUID();

  database
    .insert(schema.sessions)
    .values({
      id,
      createdAt: now,
      expiresAt,
      lastSeenAt: now,
      userAgent: params.userAgent ?? null,
    })
    .run();

  purgeExpired(database, now);
  return { id, expiresAt };
}

export type SessionCheck =
  | { valid: true; sessionId: string; expiresAt: number; renewed: boolean }
  | { valid: false };

/** Comprueba la sesión y la extiende si le queda poco (renovación deslizante). */
export function readSession(
  database: FluxServerDb,
  sessionId: string | null,
  now = Date.now(),
): SessionCheck {
  if (!sessionId) return { valid: false };

  const row = database
    .select()
    .from(schema.sessions)
    .where(sql`${schema.sessions.id} = ${sessionId}`)
    .get();

  if (!row || row.expiresAt <= now) return { valid: false };

  let expiresAt = row.expiresAt;
  let renewed = false;
  if (expiresAt - now < SLIDING_THRESHOLD_MS) {
    expiresAt = now + env().FLUX_SESSION_DAYS * DAY_MS;
    renewed = true;
  }

  database
    .update(schema.sessions)
    .set({ lastSeenAt: now, expiresAt })
    .where(sql`${schema.sessions.id} = ${sessionId}`)
    .run();

  return { valid: true, sessionId, expiresAt, renewed };
}

export function destroySession(database: FluxServerDb, sessionId: string | null): void {
  if (!sessionId) return;
  database.delete(schema.sessions).where(sql`${schema.sessions.id} = ${sessionId}`).run();
}

export function purgeExpired(database: FluxServerDb, now = Date.now()): void {
  database.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now)).run();
}

/* -------------------------------------------------------------------------- */
/* Cookies y cabeceras                                                         */
/* -------------------------------------------------------------------------- */

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function sessionCookie(sessionId: string, expiresAt: number, now = Date.now()): string {
  const maxAge = Math.max(0, Math.floor((expiresAt - now) / 1000));
  const secure = env().FLUX_PUBLIC_ORIGIN.startsWith("https://") || env().isProduction;
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}`,
    "HttpOnly",
    secure ? "Secure" : null,
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAge}`,
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

/** CSRF: `SameSite=Lax` más cabecera obligatoria en lo que modifica. */
export function hasCsrfHeader(request: Request): boolean {
  return request.headers.get(CSRF_HEADER) === "1";
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "local";
}
