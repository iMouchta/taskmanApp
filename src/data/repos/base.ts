import type { Table } from "dexie";

import { uuidv7 } from "@/domain/ids";
import type { SyncTable } from "@/domain/schemas";

import { db as defaultDb, type FluxDatabase } from "../db";
import { enqueue } from "../outbox";
import { requestSyncAfterWrite } from "../syncScheduler";

/** Campos que toda entidad sincronizable comparte (ARCHITECTURE §4.1). */
export type Syncable = {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

export type RepoContext = {
  database?: FluxDatabase;
  /** Epoch ms. Los tests lo inyectan; en la app es el reloj del dispositivo. */
  now?: number;
};

/** La tabla tipada, sin repetir los genéricos de Dexie en cada repo. */
function store<T extends Syncable>(database: FluxDatabase, table: SyncTable): Table<T, string> {
  return database.table<T, string>(table);
}

function resolve(context: RepoContext | undefined): { database: FluxDatabase; now: number } {
  return {
    database: context?.database ?? defaultDb(),
    now: context?.now ?? Date.now(),
  };
}

/** Un id nuevo para una entidad sincronizable. */
export function newId(now = Date.now()): string {
  return uuidv7(now);
}

/**
 * Guarda el registro y encola su snapshot **en la misma transacción**
 * (ARCHITECTURE §5.1). Es la única puerta de escritura de la app.
 */
export async function write<T extends Syncable>(
  table: SyncTable,
  record: T,
  context?: RepoContext,
): Promise<T> {
  const { database, now } = resolve(context);
  const next = { ...record, updatedAt: now };

  await database.transaction("rw", database.table(table), database.outbox, async () => {
    await store<T>(database, table).put(next);
    await enqueue(database, table, next, now);
  });

  // Dos segundos después de la última escritura, el motor empuja el outbox.
  requestSyncAfterWrite();

  return next;
}

/** Crea un registro completando `id`, `createdAt`, `updatedAt` y `deletedAt`. */
export async function create<T extends Syncable>(
  table: SyncTable,
  draft: Omit<T, "createdAt" | "updatedAt" | "deletedAt" | "id"> & { id?: string },
  context?: RepoContext,
): Promise<T> {
  const { now } = resolve(context);
  const record = {
    ...draft,
    id: draft.id ?? newId(now),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  } as unknown as T;
  return write(table, record, context);
}

/** Aplica cambios parciales a un registro existente. */
export async function patch<T extends Syncable>(
  table: SyncTable,
  id: string,
  changes: Partial<Omit<T, "id" | "createdAt">>,
  context?: RepoContext,
): Promise<T | null> {
  const { database } = resolve(context);
  const current = await store<T>(database, table).get(id);
  if (!current) return null;
  return write(table, { ...current, ...changes } as T, context);
}

/** Soft delete (ARCHITECTURE §4.1): nunca se borra una fila sincronizada. */
export async function softDelete<T extends Syncable>(
  table: SyncTable,
  id: string,
  context?: RepoContext,
): Promise<T | null> {
  const { now } = resolve(context);
  return patch<T>(table, id, { deletedAt: now } as Partial<Omit<T, "id" | "createdAt">>, context);
}

/** Deshacer un borrado: el gesto de la UI siempre tiene vuelta atrás. */
export async function restore<T extends Syncable>(
  table: SyncTable,
  id: string,
  context?: RepoContext,
): Promise<T | null> {
  return patch<T>(table, id, { deletedAt: null } as Partial<Omit<T, "id" | "createdAt">>, context);
}

/** Lee un registro vivo (o `null` si no existe o está borrado). */
export async function get<T extends Syncable>(
  table: SyncTable,
  id: string,
  context?: RepoContext,
): Promise<T | null> {
  const { database } = resolve(context);
  const record = await store<T>(database, table).get(id);
  return record && record.deletedAt === null ? record : null;
}

/** Todos los registros vivos de una tabla. */
export async function all<T extends Syncable>(
  table: SyncTable,
  context?: RepoContext,
): Promise<T[]> {
  const { database } = resolve(context);
  const records = await store<T>(database, table).toArray();
  return records.filter((record) => record.deletedAt === null);
}

/** Igual que `all`, incluyendo los borrados (sync y exportación). */
export async function allIncludingDeleted<T extends Syncable>(
  table: SyncTable,
  context?: RepoContext,
): Promise<T[]> {
  const { database } = resolve(context);
  return store<T>(database, table).toArray();
}

export function byOrder<T extends { order: number; createdAt: number }>(records: T[]): T[] {
  return [...records].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

/** Siguiente `order` libre, para añadir al final de una lista. */
export function nextOrder(records: readonly { order: number }[]): number {
  return records.reduce((max, record) => Math.max(max, record.order + 1), 0);
}

export { defaultDb as database };
