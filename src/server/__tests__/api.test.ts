import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Category } from "@/domain/schemas";

import { createSession, resetRateLimit, SESSION_COOKIE, sessionCookie } from "../auth";
import { handleApiRequest } from "../api";
import { listSubscriptions } from "../push";
import type { FluxServerDb } from "../db";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

const T0 = Date.UTC(2026, 11, 2, 15, 0, 0);

let database: FluxServerDb;
let cookie: string;

function request(
  path: string,
  init: RequestInit & { withSession?: boolean; withCsrf?: boolean } = {},
): Request {
  const headers = new Headers(init.headers);
  if (init.withCsrf !== false) headers.set("x-flux", "1");
  if (init.withSession !== false) headers.set("cookie", cookie);
  if (init.body) headers.set("content-type", "application/json");

  return new Request(`http://flux.local${path}`, { ...init, headers });
}

type JsonBody = Record<string, unknown> | null;

async function call(req: Request): Promise<{ status: number; body: JsonBody }> {
  const response = await handleApiRequest(req, { database, now: T0 });
  if (!response) throw new Error("la API no respondió");
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as JsonBody) : null };
}

function category(overrides: Partial<Category> = {}): Category {
  return {
    id: "cat-1",
    name: "Salud",
    emoji: "✚",
    tone: "cyan",
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  testEnv();
  database = freshServerDatabase();
  const session = createSession(database, { now: T0 });
  cookie = sessionCookie(session.id, session.expiresAt, T0).split(";")[0]!;
});

afterEach(() => {
  closeServerDatabase(database);
  resetRateLimit();
});

describe("rutas de la API (ARCHITECTURE §6)", () => {
  it("ignora lo que no empieza por /api/", async () => {
    const response = await handleApiRequest(new Request("http://flux.local/habitos"), {
      database,
      now: T0,
    });
    expect(response).toBeNull();
  });

  it("/api/health responde sin sesión", async () => {
    const { status, body } = await call(request("/api/health", { withSession: false }));
    expect(status).toBe(200);
    expect(body?.ok).toBe(true);
    expect(body?.password).toBe(false);
  });

  it("sin sesión, /api/sync responde 401", async () => {
    const { status, body } = await call(
      request("/api/sync", {
        method: "POST",
        withSession: false,
        body: JSON.stringify({ clientId: "c1", since: 0, changes: [] }),
      }),
    );
    expect(status).toBe(401);
    expect(body?.error).toBe("unauthorized");
  });

  it("sin la cabecera X-Flux, una escritura responde 403", async () => {
    const { status, body } = await call(
      request("/api/sync", {
        method: "POST",
        withCsrf: false,
        body: JSON.stringify({ clientId: "c1", since: 0, changes: [] }),
      }),
    );
    expect(status).toBe(403);
    expect(body?.error).toBe("missing-csrf-header");
  });

  it("login correcto deja cookie de sesión; incorrecto responde 401", async () => {
    const ok = await handleApiRequest(
      request("/api/auth/login", {
        method: "POST",
        withSession: false,
        body: JSON.stringify({ password: "dev" }),
      }),
      { database, now: T0 },
    );
    expect(ok?.status).toBe(200);
    expect(ok?.headers.get("set-cookie")).toContain(SESSION_COOKIE);

    const bad = await call(
      request("/api/auth/login", {
        method: "POST",
        withSession: false,
        body: JSON.stringify({ password: "mala" }),
      }),
    );
    expect(bad.status).toBe(401);
  });

  it("/api/auth/session informa del estado", async () => {
    const authenticated = await call(request("/api/auth/session"));
    expect(authenticated.body).toMatchObject({ authenticated: true });

    const anonymous = await call(request("/api/auth/session", { withSession: false }));
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toEqual({ authenticated: false });
  });

  it("/api/sync aplica cambios y /api/export los devuelve", async () => {
    const sync = await call(
      request("/api/sync", {
        method: "POST",
        body: JSON.stringify({
          clientId: "c1",
          since: 0,
          changes: [{ table: "categories", record: category() }],
        }),
      }),
    );
    expect(sync.status).toBe(200);
    expect(sync.body?.applied).toHaveLength(1);

    const exported = await call(request("/api/export"));
    expect((exported.body?.tables as Record<string, unknown[]>).categories).toHaveLength(1);
    expect(exported.body?.rev).toBe(1);
  });

  it("/api/sync valida el cuerpo", async () => {
    const { status, body } = await call(
      request("/api/sync", { method: "POST", body: JSON.stringify({ since: "ayer" }) }),
    );
    expect(status).toBe(400);
    expect(body?.error).toBe("bad-request");
  });

  it("/api/client-errors guarda y deduplica", async () => {
    const payload = JSON.stringify({
      errors: [
        { message: "boom", stack: "at x", context: { route: "/" } },
        { message: "boom", stack: "at x" },
      ],
    });
    const first = await call(request("/api/client-errors", { method: "POST", body: payload }));
    expect(first.body?.stored).toBe(1);

    const again = await call(request("/api/client-errors", { method: "POST", body: payload }));
    expect(again.body?.stored).toBe(0);
  });

  it("/api/logout borra la sesión", async () => {
    const response = await handleApiRequest(request("/api/auth/logout", { method: "POST" }), {
      database,
      now: T0,
    });
    expect(response?.headers.get("set-cookie")).toContain("Max-Age=0");

    const after = await call(request("/api/auth/session"));
    expect(after.status).toBe(401);
  });

  it("una ruta desconocida de la API responde 404", async () => {
    const { status } = await call(request("/api/lo-que-sea"));
    expect(status).toBe(404);
  });
});

describe("notificaciones", () => {
  const subscription = {
    endpoint: "https://push.test/xyz",
    keys: { p256dh: "clave", auth: "secreto" },
  };

  it("/api/push/key devuelve null cuando no hay claves VAPID", async () => {
    const { status, body } = await call(request("/api/push/key"));
    expect(status).toBe(200);
    expect(body?.publicKey).toBeNull();
  });

  it("guarda y borra una suscripción", async () => {
    const saved = await call(
      request("/api/push/subscribe", { method: "POST", body: JSON.stringify(subscription) }),
    );
    expect(saved.body).toEqual({ ok: true });
    expect(listSubscriptions(database)).toHaveLength(1);

    const removed = await call(
      request("/api/push/unsubscribe", {
        method: "POST",
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }),
    );
    expect(removed.body).toEqual({ ok: true });
    expect(listSubscriptions(database)).toEqual([]);
  });

  it("rechaza una suscripción mal formada", async () => {
    const { status, body } = await call(
      request("/api/push/subscribe", { method: "POST", body: JSON.stringify({ endpoint: "x" }) }),
    );
    expect(status).toBe(400);
    expect(body?.error).toBe("invalid-subscription");
  });

  it("la prueba responde que no se envió nada si no hay claves", async () => {
    const { body } = await call(request("/api/push/test", { method: "POST" }));
    expect(body?.ok).toBe(false);
  });

  it("una acción con un hábito inexistente responde 400 y no escribe", async () => {
    const { status, body } = await call(
      request("/api/notifications/action", {
        method: "POST",
        body: JSON.stringify({ action: "done", habitId: "no-existe" }),
      }),
    );
    expect(status).toBe(400);
    expect(body?.ok).toBe(false);
  });

  it("las rutas de push exigen sesión", async () => {
    const { status } = await call(
      request("/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify(subscription),
        withSession: false,
      }),
    );
    expect(status).toBe(401);
  });
});
