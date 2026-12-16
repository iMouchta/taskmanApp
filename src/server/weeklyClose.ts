/**
 * Cierre semanal en el servidor (ARCHITECTURE §6.5).
 *
 * Usa el mismo dominio que el cliente y los mismos ids deterministas
 * (`grant:{rewardId}:{weekId}`), así que los dos pueden cerrar la semana sin
 * duplicar nada: el upsert de `/api/sync` lo resuelve.
 */
import { sql } from "drizzle-orm";

import { closeWeek, weeksPendingClose } from "@/domain/rewards";
import { weekScore } from "@/domain/scoring";
import type {
  Habit,
  HabitLog,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Settings,
} from "@/domain/schemas";
import { logicalDate, weekId as weekIdOf, weekRange } from "@/domain/time";

import type { FluxServerDb } from "./db";
import { schema } from "./db";
import { log } from "./logger";

const LAST_CLOSED_KEY = "lastClosedWeek";

function rows<T>(database: FluxServerDb, table: keyof typeof schema.syncTables): T[] {
  return database
    .select()
    .from(schema.syncTables[table])
    .all()
    .map((row) => row.record as T)
    .filter((record) => (record as { deletedAt: number | null }).deletedAt === null);
}

function readLastClosed(database: FluxServerDb): string | null {
  const row = database
    .select()
    .from(schema.serverMeta)
    .where(sql`${schema.serverMeta.key} = ${LAST_CLOSED_KEY}`)
    .get();
  return typeof row?.value === "string" ? row.value : null;
}

function writeLastClosed(database: FluxServerDb, value: string): void {
  database
    .insert(schema.serverMeta)
    .values({ key: LAST_CLOSED_KEY, value })
    .onConflictDoUpdate({ target: schema.serverMeta.key, set: { value } })
    .run();
}

/**
 * Cierra las semanas pendientes. Devuelve los ids de las semanas cerradas.
 * Escribe los grants con una `rev` nueva para que el cliente los reciba.
 */
export function runServerWeeklyClose(database: FluxServerDb, now = Date.now()): string[] {
  const settings = rows<Settings>(database, "settings")[0];
  if (!settings) return [];

  const time = { timezone: settings.timezone, dayStartHour: settings.dayStartHour };
  const today = logicalDate(now, time.timezone, time.dayStartHour);

  const habits = rows<Habit>(database, "habits");
  const logs = rows<HabitLog>(database, "habit_logs");
  const restDays = rows<RestDay>(database, "rest_days");
  const rewards = rows<Reward>(database, "rewards");
  const ledger = rows<RewardLedgerEntry>(database, "reward_ledger");

  if (rewards.length === 0) return [];

  const firstWeek = weekIdOf(
    logs.map((entry) => entry.date).sort((a, b) => (a < b ? -1 : 1))[0] ?? today,
  );
  const pending = weeksPendingClose(readLastClosed(database), today, firstWeek);
  if (pending.length === 0) return [];

  const closed: string[] = [];

  for (const id of pending) {
    const { start, end } = weekRange(id);
    const score = weekScore(id, {
      habits,
      logs: logs.filter((entry) => entry.date >= start && entry.date <= end),
      restDays,
      settings: time,
    });

    const result = closeWeek({
      weekId: id,
      weekPercent: score.percent,
      rewards,
      ledger,
      now,
      settings: time,
    });

    for (const grant of result.grants) {
      upsertLedgerEntry(database, grant.entry);
      const index = ledger.findIndex((entry) => entry.id === grant.entry.id);
      if (index === -1) ledger.push(grant.entry);
      else ledger[index] = grant.entry;
    }

    writeLastClosed(database, id);
    closed.push(id);
  }

  if (closed.length > 0) log.info("Cierre semanal del servidor", { weeks: closed });
  return closed;
}

function upsertLedgerEntry(database: FluxServerDb, entry: RewardLedgerEntry): void {
  const table = schema.syncTables.reward_ledger;
  const existing = database
    .select()
    .from(table)
    .where(sql`${table.id} = ${entry.id}`)
    .get();

  // Si el cliente ya envió un grant igual o más nuevo, no hay nada que hacer.
  if (existing && existing.updatedAt >= entry.updatedAt) return;

  const revRow = database
    .select()
    .from(schema.serverMeta)
    .where(sql`${schema.serverMeta.key} = 'globalRev'`)
    .get();
  const rev = (typeof revRow?.value === "number" ? revRow.value : 0) + 1;

  database
    .insert(table)
    .values({
      id: entry.id,
      record: entry,
      updatedAt: entry.updatedAt,
      deletedAt: entry.deletedAt,
      rev,
    })
    .onConflictDoUpdate({
      target: table.id,
      set: { record: entry, updatedAt: entry.updatedAt, deletedAt: entry.deletedAt, rev },
    })
    .run();

  database
    .insert(schema.serverMeta)
    .values({ key: "globalRev", value: rev })
    .onConflictDoUpdate({ target: schema.serverMeta.key, set: { value: rev } })
    .run();
}
