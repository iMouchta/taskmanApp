/**
 * Motor de sync del cliente contra el handler real (ARCHITECTURE §5.5):
 * SQLite en memoria + fake-indexeddb, sin red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api";
import { createSession, sessionCookie } from "@/server/auth";
import { closeServerDatabase, freshServerDatabase, testEnv } from "@/server/__tests__/helpers";
import type { FluxServerDb } from "@/server/db";
import { exportAll } from "@/server/sync";

import type { FluxDatabase } from "../db";
import { getMeta, META_KEYS } from "../meta";
import { categoriesRepo, tasksRepo } from "../repos";
import { pending } from "../outbox";
import { syncNow } from "../sync";
import { closeDatabase, context, freshDatabase, T0 } from "./helpers";

let server: FluxServerDb;
let client: FluxDatabase;
let cookie: string;

/** `fetch` falso que entrega las peticiones al handler del servidor. */
function serverFetch(options: { status?: number } = {}): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (options.status) {
      return new Response(JSON.stringify({ error: "nope" }), { status: options.status });
    }
    const url = typeof input === "string" ? `http://flux.local${input}` : String(input);
    const headers = new Headers(init?.headers);
    headers.set("cookie", cookie);
    const response = await handleApiRequest(new Request(url, { ...init, headers }), {
      database: server,
      now: T0,
    });
    return response ?? new Response("null", { status: 404 });
  }) as typeof fetch;
}

beforeEach(() => {
  testEnv();
  server = freshServerDatabase();
  const session = createSession(server, { now: T0 });
  cookie = sessionCookie(session.id, session.expiresAt, T0).split(";")[0]!;
  client = freshDatabase();
});

afterEach(async () => {
  closeServerDatabase(server);
  await closeDatabase(client);
});

describe("motor de sync del cliente", () => {
  it("sube lo escrito offline y vacía el outbox", async () => {
    await categoriesRepo.add({ name: "Salud", emoji: "✚", tone: "cyan" }, context(client, T0));
    expect(await client.outbox.count()).toBe(1);

    const outcome = await syncNow({ database: client, fetcher: serverFetch(), now: T0 });

    expect(outcome.state).toBe("idle");
    expect(outcome.pushed).toBe(1);
    expect(await client.outbox.count()).toBe(0);
    expect(exportAll(server).categories).toHaveLength(1);
    expect(await getMeta<number>(client, META_KEYS.lastRev, 0)).toBe(1);
  });

  it("baja lo que el servidor tiene y no lo vuelve a encolar", async () => {
    await handleApiRequest(
      new Request("http://flux.local/api/sync", {
        method: "POST",
        headers: { "x-flux": "1", cookie, "content-type": "application/json" },
        body: JSON.stringify({
          clientId: "otro",
          since: 0,
          changes: [
            {
              table: "categories",
              record: {
                id: "cat-remota",
                name: "Desde el servidor",
                emoji: "✦",
                tone: "cyan",
                order: 0,
                createdAt: T0,
                updatedAt: T0,
                deletedAt: null,
              },
            },
          ],
        }),
      }),
      { database: server, now: T0 },
    );

    const outcome = await syncNow({ database: client, fetcher: serverFetch(), now: T0 });

    expect(outcome.pulled).toBe(1);
    expect((await client.categories.get("cat-remota"))?.name).toBe("Desde el servidor");
    expect(await client.outbox.count()).toBe(0);
  });

  it("LWW: un cambio local más nuevo gana y el viejo del servidor no lo pisa", async () => {
    const created = await categoriesRepo.add(
      { name: "Local", emoji: "✚", tone: "cyan" },
      context(client, T0),
    );
    await syncNow({ database: client, fetcher: serverFetch(), now: T0 });

    // El servidor recibe una versión vieja desde otro cliente.
    await handleApiRequest(
      new Request("http://flux.local/api/sync", {
        method: "POST",
        headers: { "x-flux": "1", cookie, "content-type": "application/json" },
        body: JSON.stringify({
          clientId: "otro",
          since: 0,
          changes: [{ table: "categories", record: { ...created, name: "Vieja", updatedAt: T0 - 1 } }],
        }),
      }),
      { database: server, now: T0 },
    );

    await syncNow({ database: client, fetcher: serverFetch(), now: T0 + 10 });
    expect((await client.categories.get(created.id))?.name).toBe("Local");
  });

  it("un cambio local pendiente no se pisa con lo que baja", async () => {
    const created = await categoriesRepo.add(
      { name: "Primera", emoji: "✚", tone: "cyan" },
      context(client, T0),
    );
    await syncNow({ database: client, fetcher: serverFetch(), now: T0 });

    // Cambio local sin subir todavía.
    await categoriesRepo.update(created.id, { name: "Editada aquí" }, context(client, T0 + 100));
    const queued = await pending(client);
    expect(queued).toHaveLength(1);

    // El servidor responde con su versión anterior.
    const outcome = await syncNow({
      database: client,
      fetcher: serverFetch(),
      now: T0 + 110,
    });

    expect(outcome.state).toBe("idle");
    expect((await client.categories.get(created.id))?.name).toBe("Editada aquí");
  });

  it("el outbox coalesce varios cambios del mismo registro", async () => {
    const created = await tasksRepo.add({ title: "Una" }, context(client, T0));
    await tasksRepo.update(created.id, { title: "Dos" }, context(client, T0 + 1));
    await tasksRepo.update(created.id, { title: "Tres" }, context(client, T0 + 2));

    expect(await client.outbox.count()).toBe(1);
    await syncNow({ database: client, fetcher: serverFetch(), now: T0 });
    expect((exportAll(server).tasks[0] as { title: string }).title).toBe("Tres");
  });

  it("un 401 pausa la sync y lo anota", async () => {
    await categoriesRepo.add({ name: "Salud", emoji: "✚", tone: "cyan" }, context(client, T0));

    const outcome = await syncNow({
      database: client,
      fetcher: serverFetch({ status: 401 }),
      now: T0,
    });

    expect(outcome.state).toBe("unauthorized");
    expect(await client.outbox.count()).toBe(1);
    expect(await getMeta<string | null>(client, META_KEYS.lastSyncError, null)).toBe("unauthorized");
  });

  it("un error de red deja el cambio en el outbox", async () => {
    await categoriesRepo.add({ name: "Salud", emoji: "✚", tone: "cyan" }, context(client, T0));

    const outcome = await syncNow({
      database: client,
      fetcher: (() => Promise.reject(new Error("sin red"))) as unknown as typeof fetch,
      now: T0,
    });

    expect(outcome.state).toBe("error");
    expect(await client.outbox.count()).toBe(1);
  });

  it("un dispositivo nuevo se trae todo desde cero", async () => {
    await categoriesRepo.add({ name: "Salud", emoji: "✚", tone: "cyan" }, context(client, T0));
    await tasksRepo.add({ title: "Limpiar" }, context(client, T0));
    await syncNow({ database: client, fetcher: serverFetch(), now: T0 });

    // Otro dispositivo: base local vacía, mismo servidor.
    const otherClient = freshDatabase();
    const outcome = await syncNow({ database: otherClient, fetcher: serverFetch(), now: T0 });

    expect(outcome.pulled).toBe(2);
    expect(await otherClient.categories.count()).toBe(1);
    expect(await otherClient.tasks.count()).toBe(1);
    await closeDatabase(otherClient);
  });

  it("no sincroniza si el navegador se declara sin conexión", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      value: { onLine: false },
      configurable: true,
    });

    const fetcher = vi.fn();
    const outcome = await syncNow({
      database: client,
      fetcher: fetcher as unknown as typeof fetch,
      now: T0,
    });

    expect(outcome.state).toBe("offline");
    expect(fetcher).not.toHaveBeenCalled();

    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
});
