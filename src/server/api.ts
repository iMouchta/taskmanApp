/**
 * Rutas `/api/*` (ARCHITECTURE §6).
 *
 * La versión instalada de TanStack Start no expone rutas de servidor por
 * archivo, así que el entry (`src/server.ts`) delega aquí antes de entregar el
 * shell (D-038). Todo lo que modifica exige sesión y la cabecera `X-Flux: 1`.
 */
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";

import { desc, sql } from "drizzle-orm";
import { z } from "zod";

import { db as defaultDb, schema, type FluxServerDb } from "./db";
import {
  clearCookie,
  clientIp,
  hasCsrfHeader,
  login,
  readCookie,
  readSession,
  SESSION_COOKIE,
  sessionCookie,
  destroySession,
} from "./auth";
import { env } from "./env";
import { log } from "./logger";
import { actionSchema, applyNotificationAction } from "./notificationActions";
import { removeSubscription, saveSubscription, sendPush } from "./push";
import { currentRev, exportAll, handleSync, importAll, syncRequestSchema } from "./sync";
import { runServerWeeklyClose } from "./weeklyClose";

export type ApiContext = { database: FluxServerDb; now: number };

const json = (body: unknown, init: ResponseInit = {}): Response =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...(init.headers ?? {}) },
  });

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Devuelve `null` si la petición no es para la API. */
export async function handleApiRequest(
  request: Request,
  context?: Partial<ApiContext>,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return null;

  const database = context?.database ?? defaultDb();
  const now = context?.now ?? Date.now();
  const path = url.pathname.slice("/api".length);

  try {
    return await route({ request, url, path, database, now });
  } catch (error) {
    log.error("Error en la API", {
      path,
      message: error instanceof Error ? error.message : String(error),
    });
    return json({ error: "server-error" }, { status: 500 });
  }
}

type RouteParams = {
  request: Request;
  url: URL;
  path: string;
  database: FluxServerDb;
  now: number;
};

async function route(params: RouteParams): Promise<Response> {
  const { request, path, database, now } = params;

  if (path === "/health") return health(database, now);

  if (path === "/auth/login" && request.method === "POST") {
    return loginRoute(request, database, now);
  }

  // A partir de aquí hace falta sesión.
  const sessionId = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const session = readSession(database, sessionId, now);

  if (path === "/auth/session") {
    return session.valid
      ? json({ authenticated: true, expiresAt: session.expiresAt })
      : json({ authenticated: false }, { status: 401 });
  }

  if (!session.valid) return json({ error: "unauthorized" }, { status: 401 });

  if (MUTATING.has(request.method) && !hasCsrfHeader(request)) {
    return json({ error: "missing-csrf-header" }, { status: 403 });
  }

  const headers = session.renewed
    ? { "set-cookie": sessionCookie(session.sessionId, session.expiresAt, now) }
    : undefined;

  if (path === "/auth/logout" && request.method === "POST") {
    destroySession(database, session.sessionId);
    return json({ ok: true }, { headers: { "set-cookie": clearCookie() } });
  }

  if (path === "/sync" && request.method === "POST") {
    return syncRoute(request, database, now, headers);
  }

  if (path === "/export" && request.method === "GET") {
    return json(
      { version: 1, exportedAt: now, rev: currentRev(database), tables: exportAll(database) },
      { headers },
    );
  }

  if (path === "/import" && request.method === "POST") {
    return importRoute(request, database, now, headers);
  }

  if (path === "/client-errors" && request.method === "POST") {
    return clientErrorsRoute(request, database, now, headers);
  }

  if (path === "/push/key" && request.method === "GET") {
    const configuration = env();
    return json({ publicKey: configuration.FLUX_VAPID_PUBLIC || null }, { headers });
  }

  if (path === "/push/subscribe" && request.method === "POST") {
    return subscribeRoute(request, database, now, headers);
  }

  if (path === "/push/unsubscribe" && request.method === "POST") {
    return unsubscribeRoute(request, database, headers);
  }

  if (path === "/push/test" && request.method === "POST") {
    const result = await sendPush(
      database,
      {
        title: "Flux",
        body: "Las notificaciones funcionan.",
        tag: "test",
        url: "/ajustes",
        data: { kind: "test" },
      },
      { now },
    );
    return json({ ok: result.sent > 0, ...result }, { headers });
  }

  if (path === "/notifications/action" && request.method === "POST") {
    return actionRoute(request, database, now, headers);
  }

  return json({ error: "not-found" }, { status: 404 });
}

const subscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

async function subscribeRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
  headers: Record<string, string> | undefined,
): Promise<Response> {
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid-subscription" }, { status: 400, headers });

  saveSubscription(database, parsed.data, now);
  log.info("Suscripción push guardada");
  return json({ ok: true }, { headers });
}

async function unsubscribeRoute(
  request: Request,
  database: FluxServerDb,
  headers: Record<string, string> | undefined,
): Promise<Response> {
  const parsed = z
    .object({ endpoint: z.string().url() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid-subscription" }, { status: 400, headers });

  removeSubscription(database, parsed.data.endpoint);
  return json({ ok: true }, { headers });
}

async function actionRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
  headers: Record<string, string> | undefined,
): Promise<Response> {
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid-action" }, { status: 400, headers });

  const result = applyNotificationAction(database, parsed.data, now);
  return json(result, { status: result.ok ? 200 : 400, headers });
}

function health(database: FluxServerDb, now: number): Response {
  const configuration = env();
  let databaseOk = true;
  try {
    database.select().from(schema.serverMeta).limit(1).all();
  } catch {
    databaseOk = false;
  }

  return json({
    ok: databaseOk,
    time: now,
    database: databaseOk,
    password: configuration.hasPassword,
    push: configuration.hasPush,
  });
}

async function loginRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
): Promise<Response> {
  if (!hasCsrfHeader(request)) {
    return json({ error: "missing-csrf-header" }, { status: 403 });
  }

  const body = await readJson(request);
  const parsed = z.object({ password: z.string().min(1) }).safeParse(body);
  if (!parsed.success) return json({ error: "bad-request" }, { status: 400 });

  const outcome = await login(database, {
    password: parsed.data.password,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
    now,
  });

  if (!outcome.ok) {
    const status = outcome.reason === "rate-limited" ? 429 : 401;
    return json(
      { error: outcome.reason, retryAfterMs: outcome.retryAfterMs ?? null },
      { status },
    );
  }

  return json(
    { ok: true, expiresAt: outcome.expiresAt },
    { headers: { "set-cookie": sessionCookie(outcome.sessionId, outcome.expiresAt, now) } },
  );
}

async function syncRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
  headers?: Record<string, string>,
): Promise<Response> {
  const parsed = syncRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: "bad-request", detail: parsed.error.issues[0]?.message ?? null },
      { status: 400 },
    );
  }

  const response = handleSync(database, parsed.data);
  // El cierre semanal del servidor usa los mismos ids deterministas que el
  // cliente, así que puede correr tras cada sync sin duplicar nada.
  runServerWeeklyClose(database, now);

  return json(response, { headers });
}

async function importRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
  headers?: Record<string, string>,
): Promise<Response> {
  const body = await readJson(request);
  const parsed = z
    .object({ tables: z.record(z.string(), z.array(z.unknown())) })
    .safeParse(body);
  if (!parsed.success) return json({ error: "bad-request" }, { status: 400 });

  const result = importAll(database, parsed.data.tables, now);
  log.info("Importación completa", result);
  return json(result, { headers });
}

const clientErrorSchema = z.object({
  message: z.string().min(1).max(2000),
  stack: z.string().max(20_000).nullable().optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

/** Máximo 20 errores por hora, deduplicados por hash (ARCHITECTURE §6.7). */
const ERROR_LIMIT_PER_HOUR = 20;

async function clientErrorsRoute(
  request: Request,
  database: FluxServerDb,
  now: number,
  headers?: Record<string, string>,
): Promise<Response> {
  const body = await readJson(request);
  const parsed = z
    .object({ errors: z.array(clientErrorSchema).max(50) })
    .safeParse(body);
  if (!parsed.success) return json({ error: "bad-request" }, { status: 400 });

  const recent = database
    .select()
    .from(schema.clientErrors)
    .where(sql`${schema.clientErrors.receivedAt} > ${now - 3_600_000}`)
    .orderBy(desc(schema.clientErrors.receivedAt))
    .all();

  const seen = new Set(recent.map((row) => row.hash));
  let stored = 0;

  for (const error of parsed.data.errors) {
    if (recent.length + stored >= ERROR_LIMIT_PER_HOUR) break;
    const hash = createHash("sha256")
      .update(`${error.message}\n${error.stack ?? ""}`)
      .digest("hex")
      .slice(0, 32);
    if (seen.has(hash)) continue;
    seen.add(hash);

    database
      .insert(schema.clientErrors)
      .values({
        id: randomUUID(),
        receivedAt: now,
        hash,
        message: error.message,
        stack: error.stack ?? null,
        context: error.context ?? null,
      })
      .run();
    stored += 1;
    log.error("Error del cliente", { message: error.message, hash });
  }

  return json({ stored }, { headers });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
