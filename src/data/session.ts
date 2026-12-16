/**
 * Sesión en el cliente (ARCHITECTURE §6.4).
 *
 * La app funciona sin red: lo último que supimos de la sesión queda en `meta`
 * y se confía en ello mientras no haya conexión. Con red, se comprueba contra
 * `/api/auth/session`.
 */
import { db, type FluxDatabase } from "./db";
import { getMeta, META_KEYS, setMeta } from "./meta";
import { resumeSync } from "./syncScheduler";

export type SessionInfo = {
  authenticated: boolean;
  expiresAt: number | null;
  /** Cuándo se comprobó por última vez contra el servidor. */
  checkedAt: number | null;
};

const UNKNOWN: SessionInfo = { authenticated: false, expiresAt: null, checkedAt: null };

export async function readSession(database: FluxDatabase = db()): Promise<SessionInfo> {
  return getMeta<SessionInfo>(database, META_KEYS.session, UNKNOWN);
}

export async function checkSession(
  options: { fetcher?: typeof fetch; database?: FluxDatabase; now?: number } = {},
): Promise<SessionInfo> {
  const database = options.database ?? db();
  const now = options.now ?? Date.now();

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    // Sin red se confía en lo último conocido: la app sigue offline.
    return readSession(database);
  }

  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  try {
    const response = await fetcher("/api/auth/session", { headers: { "x-flux": "1" } });
    const body = (await response.json().catch(() => null)) as
      | { authenticated?: boolean; expiresAt?: number }
      | null;

    const info: SessionInfo = {
      authenticated: response.ok && body?.authenticated === true,
      expiresAt: body?.expiresAt ?? null,
      checkedAt: now,
    };
    await setMeta(database, META_KEYS.session, info);
    return info;
  } catch {
    return readSession(database);
  }
}

export type LoginResult = { ok: true } | { ok: false; error: string; retryAfterMs: number | null };

export async function loginWithPassword(
  password: string,
  options: { fetcher?: typeof fetch; database?: FluxDatabase; now?: number } = {},
): Promise<LoginResult> {
  const database = options.database ?? db();
  const now = options.now ?? Date.now();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);

  const response = await fetcher("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-flux": "1" },
    body: JSON.stringify({ password }),
  });

  const body = (await response.json().catch(() => null)) as
    | { ok?: boolean; error?: string; expiresAt?: number; retryAfterMs?: number | null }
    | null;

  if (!response.ok || body?.ok !== true) {
    return {
      ok: false,
      error: body?.error ?? `HTTP ${response.status}`,
      retryAfterMs: body?.retryAfterMs ?? null,
    };
  }

  await setMeta(database, META_KEYS.session, {
    authenticated: true,
    expiresAt: body.expiresAt ?? null,
    checkedAt: now,
  } satisfies SessionInfo);

  resumeSync();
  return { ok: true };
}

export async function logout(
  options: { fetcher?: typeof fetch; database?: FluxDatabase } = {},
): Promise<void> {
  const database = options.database ?? db();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  try {
    await fetcher("/api/auth/logout", { method: "POST", headers: { "x-flux": "1" } });
  } catch {
    // Sin red, al menos se olvida localmente.
  }
  await setMeta(database, META_KEYS.session, UNKNOWN);
}
