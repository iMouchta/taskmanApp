/**
 * Handler de sincronización (ARCHITECTURE §5.2).
 *
 * Last-Write-Wins por registro con un cursor global `rev`. Todo ocurre en una
 * transacción SQLite: validar, aplicar lo que sea más nuevo y devolver lo que
 * el cliente aún no tiene.
 */
import { and, asc, gt, sql } from "drizzle-orm";
import { z } from "zod";

import { syncTableSchema, tableSchemas, type SyncTable } from "@/domain/schemas";

import type { FluxServerDb } from "./db";
import { schema } from "./db";

export const MAX_CHANGES = 500;
export const PAGE_SIZE = 500;

export const syncRequestSchema = z.object({
  clientId: z.string().min(1),
  since: z.number().int().min(0),
  changes: z
    .array(z.object({ table: syncTableSchema, record: z.unknown() }))
    .max(MAX_CHANGES),
});

export type SyncRequest = z.infer<typeof syncRequestSchema>;

export type SyncResponse = {
  applied: Array<{ table: SyncTable; id: string; rev: number }>;
  rejected: Array<{ table: SyncTable; id: string; reason: string }>;
  changes: Array<{ table: SyncTable; record: unknown; rev: number }>;
  newRev: number;
  hasMore: boolean;
};

const REV_KEY = "globalRev";

function readRev(database: FluxServerDb): number {
  const row = database
    .select()
    .from(schema.serverMeta)
    .where(sql`${schema.serverMeta.key} = ${REV_KEY}`)
    .get();
  return typeof row?.value === "number" ? row.value : 0;
}

function writeRev(database: FluxServerDb, value: number): void {
  database
    .insert(schema.serverMeta)
    .values({ key: REV_KEY, value })
    .onConflictDoUpdate({ target: schema.serverMeta.key, set: { value } })
    .run();
}

export function currentRev(database: FluxServerDb): number {
  return readRev(database);
}

/**
 * Aplica los cambios del cliente y devuelve los del servidor.
 * `rev` solo avanza cuando algo se escribe de verdad.
 */
export function handleSync(database: FluxServerDb, request: SyncRequest): SyncResponse {
  const applied: SyncResponse["applied"] = [];
  const rejected: SyncResponse["rejected"] = [];

  database.transaction((tx) => {
    let rev = readRev(tx as unknown as FluxServerDb);

    for (const change of request.changes) {
      const table = schema.syncTables[change.table];
      const parsed = tableSchemas[change.table].safeParse(change.record);

      if (!parsed.success) {
        rejected.push({
          table: change.table,
          id: idOf(change.record),
          reason: parsed.error.issues[0]?.message ?? "registro inválido",
        });
        continue;
      }

      const record = parsed.data as { id: string; updatedAt: number; deletedAt: number | null };
      const existing = tx
        .select()
        .from(table)
        .where(sql`${table.id} = ${record.id}`)
        .get();

      // Empate o anterior: gana el servidor y el registro vuelve en `changes`.
      if (existing && existing.updatedAt >= record.updatedAt) continue;

      rev += 1;
      tx.insert(table)
        .values({
          id: record.id,
          record,
          updatedAt: record.updatedAt,
          deletedAt: record.deletedAt,
          rev,
        })
        .onConflictDoUpdate({
          target: table.id,
          set: { record, updatedAt: record.updatedAt, deletedAt: record.deletedAt, rev },
        })
        .run();

      applied.push({ table: change.table, id: record.id, rev });
    }

    writeRev(tx as unknown as FluxServerDb, rev);
  });

  const { changes, newRev, hasMore } = readChanges(database, request.since);

  return { applied, rejected, changes, newRev, hasMore };
}

/** Todo lo que tenga `rev > since`, en orden y paginado. */
export function readChanges(
  database: FluxServerDb,
  since: number,
  pageSize = PAGE_SIZE,
): { changes: SyncResponse["changes"]; newRev: number; hasMore: boolean } {
  const rows: Array<{ table: SyncTable; record: unknown; rev: number }> = [];

  for (const name of Object.keys(schema.syncTables) as SyncTable[]) {
    const table = schema.syncTables[name];
    const found = database
      .select()
      .from(table)
      .where(and(gt(table.rev, since)))
      .orderBy(asc(table.rev))
      .limit(pageSize + 1)
      .all();

    for (const row of found) {
      rows.push({ table: name, record: row.record, rev: row.rev });
    }
  }

  rows.sort((a, b) => a.rev - b.rev);
  const page = rows.slice(0, pageSize);
  const hasMore = rows.length > pageSize;
  // Con más páginas, el cursor avanza solo hasta lo entregado.
  const newRev = hasMore
    ? (page.at(-1)?.rev ?? since)
    : Math.max(since, readRev(database));

  return { changes: page, newRev, hasMore };
}

function idOf(record: unknown): string {
  if (record && typeof record === "object" && "id" in record) {
    const id = (record as { id: unknown }).id;
    if (typeof id === "string") return id;
  }
  return "desconocido";
}

/** Exportación completa (ARCHITECTURE §6.3 y `/api/export`). */
export function exportAll(database: FluxServerDb): Record<string, unknown[]> {
  const result: Record<string, unknown[]> = {};
  for (const name of Object.keys(schema.syncTables) as SyncTable[]) {
    const table = schema.syncTables[name];
    result[name] = database
      .select()
      .from(table)
      .all()
      .map((row) => row.record);
  }
  return result;
}

/** Importación: reemplazo completo, con `rev` nuevo para que el cliente lo baje. */
export function importAll(
  database: FluxServerDb,
  payload: Record<string, unknown[]>,
  now: number,
): { imported: number; rejected: number; newRev: number } {
  let imported = 0;
  let rejected = 0;

  database.transaction((tx) => {
    let rev = readRev(tx as unknown as FluxServerDb);

    for (const name of Object.keys(schema.syncTables) as SyncTable[]) {
      const table = schema.syncTables[name];
      tx.delete(table).run();

      for (const raw of payload[name] ?? []) {
        const parsed = tableSchemas[name].safeParse(raw);
        if (!parsed.success) {
          rejected += 1;
          continue;
        }
        const record = parsed.data as { id: string; updatedAt: number; deletedAt: number | null };
        rev += 1;
        tx.insert(table)
          .values({
            id: record.id,
            record,
            updatedAt: record.updatedAt ?? now,
            deletedAt: record.deletedAt,
            rev,
          })
          .run();
        imported += 1;
      }
    }

    writeRev(tx as unknown as FluxServerDb, rev);
  });

  return { imported, rejected, newRev: readRev(database) };
}
