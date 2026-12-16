/**
 * Motor de sincronización del cliente (ARCHITECTURE §5).
 *
 * Empuja el outbox, aplica lo que viene del servidor sin volver a encolarlo y
 * guarda el cursor `rev`. Nunca bloquea la UI: todo fallo se registra en
 * `meta.lastSyncError` y se reintenta con backoff.
 */
import { SYNC_TABLES, tableSchemas, type SyncTable } from "@/domain/schemas";

import { db as defaultDb, type FluxDatabase, type OutboxEntry } from "./db";
import { clientId as readClientId, getMeta, META_KEYS, setMeta } from "./meta";
import { acknowledge, pending } from "./outbox";

export const SYNC_URL = "/api/sync";
const BATCH = 500;

export type SyncState = "idle" | "syncing" | "offline" | "unauthorized" | "error";

export type SyncOutcome = {
  state: SyncState;
  pushed: number;
  pulled: number;
  rejected: number;
  newRev: number;
  /** Mensaje para `meta.lastSyncError`, o null si fue bien. */
  error: string | null;
};

type SyncResponse = {
  applied: Array<{ table: SyncTable; id: string; rev: number }>;
  rejected: Array<{ table: SyncTable; id: string; reason: string }>;
  changes: Array<{ table: SyncTable; record: unknown; rev: number }>;
  newRev: number;
  hasMore: boolean;
};

export type SyncOptions = {
  database?: FluxDatabase;
  /** Inyectable para los tests; por defecto `fetch` del navegador. */
  fetcher?: typeof fetch;
  now?: number;
  url?: string;
};

let running: Promise<SyncOutcome> | null = null;

/** Una sync a la vez: si ya hay una en vuelo, se reutiliza. */
export function syncNow(options: SyncOptions = {}): Promise<SyncOutcome> {
  if (running) return running;
  running = runSync(options).finally(() => {
    running = null;
  });
  return running;
}

async function runSync(options: SyncOptions): Promise<SyncOutcome> {
  const database = options.database ?? defaultDb();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? Date.now();
  const url = options.url ?? SYNC_URL;

  const outcome: SyncOutcome = {
    state: "syncing",
    pushed: 0,
    pulled: 0,
    rejected: 0,
    newRev: await getMeta<number>(database, META_KEYS.lastRev, 0),
    error: null,
  };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ...outcome, state: "offline" };
  }

  const clientIdValue = await readClientId(database, () => crypto.randomUUID());

  try {
    let guard = 0;
    for (;;) {
      guard += 1;
      if (guard > 50) break; // Nunca un bucle infinito por un servidor raro.

      const batch = await pending(database, BATCH);
      const since = await getMeta<number>(database, META_KEYS.lastRev, 0);

      const response = await fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-flux": "1" },
        body: JSON.stringify({
          clientId: clientIdValue,
          since,
          changes: batch.map((entry) => ({ table: entry.table, record: entry.record })),
        }),
      });

      if (response.status === 401) {
        await setMeta(database, META_KEYS.lastSyncError, "unauthorized");
        return { ...outcome, state: "unauthorized", error: "unauthorized" };
      }

      if (!response.ok) {
        const message = `HTTP ${response.status}`;
        await setMeta(database, META_KEYS.lastSyncError, message);
        return { ...outcome, state: "error", error: message };
      }

      const payload = (await response.json()) as SyncResponse;

      // El outbox solo se limpia si el snapshot no cambió mientras volaba.
      const confirmed = confirmedEntries(batch, payload);
      outcome.pushed += await acknowledge(database, confirmed);
      outcome.rejected += payload.rejected.length;

      outcome.pulled += await applyChanges(database, payload.changes);
      await setMeta(database, META_KEYS.lastRev, payload.newRev);
      outcome.newRev = payload.newRev;

      const morePending = (await pending(database, 1)).length > 0;
      if (!payload.hasMore && !morePending) break;
      // Si el servidor no aceptó nada y no hay más páginas, no insistas.
      if (!payload.hasMore && morePending && confirmed.length === 0) break;
    }

    await setMeta(database, META_KEYS.lastSyncAt, now);
    await setMeta(database, META_KEYS.lastSyncError, null);
    return { ...outcome, state: "idle" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await setMeta(database, META_KEYS.lastSyncError, message);
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return { ...outcome, state: offline ? "offline" : "error", error: message };
  }
}

function confirmedEntries(batch: OutboxEntry[], payload: SyncResponse): OutboxEntry[] {
  const keys = new Set<string>();
  for (const entry of payload.applied) keys.add(`${entry.table}:${entry.id}`);
  for (const entry of payload.rejected) keys.add(`${entry.table}:${entry.id}`);

  // El servidor ignora lo que ya tenía igual o más nuevo: también está resuelto.
  const sent = new Set(batch.map((entry) => `${entry.table}:${entry.recordId}`));
  for (const key of sent) {
    if (!keys.has(key)) keys.add(key);
  }

  return batch.filter((entry) => keys.has(`${entry.table}:${entry.recordId}`));
}

/**
 * Escribe lo que vino del servidor sin encolarlo de vuelta. Un registro con
 * una versión local pendiente en el outbox no se pisa: ese cambio aún no se
 * ha enviado y debe ganar su turno.
 */
async function applyChanges(
  database: FluxDatabase,
  changes: SyncResponse["changes"],
): Promise<number> {
  if (changes.length === 0) return 0;

  let applied = 0;
  const tables = SYNC_TABLES.map((name) => database.table(name));

  await database.transaction("rw", [...tables, database.outbox], async () => {
    for (const change of changes) {
      if (!SYNC_TABLES.includes(change.table)) continue;
      const parsed = tableSchemas[change.table].safeParse(change.record);
      if (!parsed.success) continue;

      const record = parsed.data as { id: string; updatedAt: number };
      const queued = await database.outbox
        .where("[table+recordId]")
        .equals([change.table, record.id])
        .first();

      if (queued) {
        const local = queued.record as { updatedAt?: number } | null;
        if ((local?.updatedAt ?? 0) >= record.updatedAt) continue;
      }

      await database.table(change.table).put(record);
      applied += 1;
    }
  });

  return applied;
}

/* -------------------------------------------------------------------------- */
/* Disparadores y backoff                                                       */
/* -------------------------------------------------------------------------- */

const MIN_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 300_000;

export function nextBackoff(previous: number): number {
  if (previous <= 0) return MIN_BACKOFF_MS;
  return Math.min(MAX_BACKOFF_MS, previous * 2);
}
