import { indexLogs, isFulfilled, versionAt } from "@/domain/habits";
import { uuidv7 } from "@/domain/ids";
import { buildRedeem, coverableUnits, rewardBalance } from "@/domain/rewards";
import type { Habit, HabitLog, HabitLogSource, Reward, RewardLedgerEntry } from "@/domain/schemas";
import { canEditDate, type LogicalDate } from "@/domain/time";

import { db as defaultDb } from "../db";
import { enqueue } from "../outbox";
import { all, get, type RepoContext, write } from "./base";

export async function list(context?: RepoContext): Promise<HabitLog[]> {
  return all<HabitLog>("habit_logs", context);
}

export async function forHabitOn(
  habitId: string,
  date: LogicalDate,
  context?: RepoContext,
): Promise<HabitLog[]> {
  const database = context?.database ?? defaultDb();
  const logs = await database.habit_logs.where("[habitId+date]").equals([habitId, date]).toArray();
  return logs.filter((log) => log.deletedAt === null);
}

export async function inRange(
  from: LogicalDate,
  to: LogicalDate,
  context?: RepoContext,
): Promise<HabitLog[]> {
  const database = context?.database ?? defaultDb();
  const logs = await database.habit_logs.where("date").between(from, to, true, true).toArray();
  return logs.filter((log) => log.deletedAt === null);
}

export type LogDraft = {
  habitId: string;
  date: LogicalDate;
  value?: number;
  source?: HabitLogSource;
  occurredAt?: number;
  id?: string;
};

/** No se permiten registros en fechas futuras (SPEC §3.2). */
export class FutureDateError extends Error {
  constructor(public readonly date: LogicalDate) {
    super("No se pueden registrar días futuros");
    this.name = "FutureDateError";
  }
}

/** Añade un registro. Varios el mismo día se suman (el dominio los agrega). */
export async function add(
  draft: LogDraft,
  today: LogicalDate,
  context?: RepoContext,
): Promise<HabitLog> {
  if (!canEditDate(draft.date, today)) throw new FutureDateError(draft.date);
  const now = context?.now ?? Date.now();

  return write<HabitLog>(
    "habit_logs",
    {
      id: draft.id ?? uuidv7(now),
      habitId: draft.habitId,
      date: draft.date,
      value: draft.value ?? 1,
      coveredUnits: 0,
      occurredAt: draft.occurredAt ?? now,
      source: draft.source ?? "app",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    { ...context, now },
  );
}

/** Quita un registro concreto (soft delete) y, si cubría una caída, su `redeem`. */
export async function remove(id: string, context?: RepoContext): Promise<HabitLog | null> {
  const database = context?.database ?? defaultDb();
  const now = context?.now ?? Date.now();
  const log = await database.habit_logs.get(id);
  if (!log || log.deletedAt !== null) return null;

  const redeems = await database.reward_ledger.where("habitLogId").equals(id).toArray();

  await database.transaction(
    "rw",
    database.habit_logs,
    database.reward_ledger,
    database.outbox,
    async () => {
      const deleted = { ...log, deletedAt: now, updatedAt: now };
      await database.habit_logs.put(deleted);
      await enqueue(database, "habit_logs", deleted, now);

      for (const entry of redeems) {
        if (entry.deletedAt !== null) continue;
        const deletedEntry = { ...entry, deletedAt: now, updatedAt: now };
        await database.reward_ledger.put(deletedEntry);
        await enqueue(database, "reward_ledger", deletedEntry, now);
      }
    },
  );

  return { ...log, deletedAt: now, updatedAt: now };
}

/** Borra todos los registros de un hábito en un día (desmarcar un `check`). */
export async function clearDay(
  habitId: string,
  date: LogicalDate,
  context?: RepoContext,
): Promise<number> {
  const logs = await forHabitOn(habitId, date, context);
  for (const log of logs) await remove(log.id, context);
  return logs.length;
}

/**
 * Marca o desmarca un hábito de `check` en un día: la acción principal de Hoy.
 * Devuelve el estado resultante para que la UI pueda ofrecer deshacer.
 */
export async function toggle(
  habit: Habit,
  date: LogicalDate,
  today: LogicalDate,
  context?: RepoContext,
): Promise<{ done: boolean; log: HabitLog | null }> {
  const existing = await forHabitOn(habit.id, date, context);
  if (existing.length > 0) {
    await clearDay(habit.id, date, context);
    return { done: false, log: null };
  }
  // Un toque significa "cumplido", así que registra la meta del día: en un
  // hábito de duración o cantidad, un 1 dejaría el día a medias (D-053).
  const log = await add({ habitId: habit.id, date, value: targetFor(habit, date) }, today, context);
  return { done: true, log };
}

/** Lo que vale un cumplimiento completo según la medida vigente ese día. */
export function targetFor(habit: Habit, date: LogicalDate): number {
  const measure = versionAt(habit, date)?.measure;
  if (measure?.kind === "duration") return measure.targetMin;
  if (measure?.kind === "count") return measure.target;
  return 1;
}

/** Suma unidades a un hábito de duración o cantidad (stepper o temporizador). */
export async function addAmount(
  habit: Habit,
  date: LogicalDate,
  value: number,
  today: LogicalDate,
  context?: RepoContext,
  source: HabitLogSource = "app",
): Promise<{ log: HabitLog; fulfilled: boolean }> {
  const log = await add({ habitId: habit.id, date, value, source }, today, context);
  const logs = await forHabitOn(habit.id, date, context);
  const version = versionAt(habit, date);
  const total = logs.reduce((sum, entry) => sum + entry.value, 0);
  return { log, fulfilled: version ? isFulfilled(version.measure, total) : false };
}

export type FallResult = {
  log: HabitLog;
  /** Unidades que cubrió la reserva. */
  covered: number;
  redeem: RewardLedgerEntry | null;
};

/**
 * Registra una caída de un hábito malo y, si se pide, la cubre con la reserva
 * (SPEC §6.2). El registro y el `redeem` se guardan en la misma transacción:
 * nunca queda una caída cubierta sin su descuento.
 */
export async function registerFall(
  params: {
    habit: Habit;
    date: LogicalDate;
    units: number;
    reward?: Reward | null;
    useReserve?: boolean;
    source?: HabitLogSource;
    id?: string;
  },
  today: LogicalDate,
  context?: RepoContext,
): Promise<FallResult> {
  if (!canEditDate(params.date, today)) throw new FutureDateError(params.date);

  const database = context?.database ?? defaultDb();
  const now = context?.now ?? Date.now();
  const logId = params.id ?? uuidv7(now);

  let covered = 0;
  let redeem: RewardLedgerEntry | null = null;

  if (params.useReserve && params.reward) {
    const ledger = await all<RewardLedgerEntry>("reward_ledger", context);
    const balance = rewardBalance(
      params.reward,
      ledger.filter((entry) => entry.rewardId === params.reward!.id),
    );
    covered = coverableUnits(balance, params.units);
    if (covered > 0) {
      redeem = buildRedeem({
        reward: params.reward,
        units: covered,
        habitLogId: logId,
        id: uuidv7(now + 1),
        now,
      });
    }
  }

  const log: HabitLog = {
    id: logId,
    habitId: params.habit.id,
    date: params.date,
    value: params.units,
    coveredUnits: covered,
    occurredAt: now,
    source: params.source ?? "app",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction(
    "rw",
    database.habit_logs,
    database.reward_ledger,
    database.outbox,
    async () => {
      await database.habit_logs.put(log);
      await enqueue(database, "habit_logs", log, now);
      if (redeem) {
        await database.reward_ledger.put(redeem);
        await enqueue(database, "reward_ledger", redeem, now);
      }
    },
  );

  return { log, covered, redeem };
}

export function find(id: string, context?: RepoContext): Promise<HabitLog | null> {
  return get<HabitLog>("habit_logs", id, context);
}

/** Índice del dominio a partir de los registros guardados. */
export async function index(context?: RepoContext) {
  return indexLogs(await list(context));
}
