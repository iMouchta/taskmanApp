import type { SyncTable } from "@/domain/schemas";

import type { FluxDatabase, OutboxEntry } from "./db";

/**
 * Encola el snapshot completo de un registro (ARCHITECTURE §4.3 y §5.1).
 *
 * Debe llamarse **dentro** de la transacción que escribe el registro: así, o se
 * guardan el cambio y su envío pendiente, o no se guarda ninguno de los dos.
 * Coalesce por `table + recordId`: solo sobrevive el último snapshot, que es el
 * único que el servidor necesita (LWW por registro).
 */
export async function enqueue(
  database: FluxDatabase,
  table: SyncTable,
  record: { id: string },
  queuedAt: number,
): Promise<void> {
  const existing = await database.outbox.where("[table+recordId]").equals([table, record.id]).first();

  if (existing?.seq !== undefined) {
    await database.outbox.update(existing.seq, { record, queuedAt });
    return;
  }

  await database.outbox.add({ table, recordId: record.id, record, queuedAt });
}

/** Los pendientes en orden de encolado, listos para `POST /api/sync`. */
export function pending(database: FluxDatabase, limit?: number): Promise<OutboxEntry[]> {
  const collection = database.outbox.orderBy("seq");
  return limit === undefined ? collection.toArray() : collection.limit(limit).toArray();
}

export function pendingCount(database: FluxDatabase): Promise<number> {
  return database.outbox.count();
}

/**
 * Borra los pendientes confirmados por el servidor, pero solo si nadie los ha
 * vuelto a tocar mientras tanto: si `queuedAt` cambió, el registro se modificó
 * después del envío y debe viajar otra vez.
 */
export async function acknowledge(
  database: FluxDatabase,
  entries: readonly OutboxEntry[],
): Promise<number> {
  let removed = 0;
  await database.transaction("rw", database.outbox, async () => {
    for (const entry of entries) {
      if (entry.seq === undefined) continue;
      const current = await database.outbox.get(entry.seq);
      if (current && current.queuedAt === entry.queuedAt) {
        await database.outbox.delete(entry.seq);
        removed += 1;
      }
    }
  });
  return removed;
}
