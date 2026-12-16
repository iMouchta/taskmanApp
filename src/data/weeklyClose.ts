/**
 * Cierre semanal en el cliente (SPEC §6.2).
 *
 * Se ejecuta al abrir la app y cada vez que cambia el día lógico, así que
 * también cierra al cruzar el lunes con la app abierta. Es idempotente: el
 * grant tiene id determinista, de modo que reabrir la app el lunes cinco veces
 * no duplica nada. Las semanas que pasaron con la app cerrada se cierran todas,
 * en orden.
 */
import { weeksPendingClose } from "@/domain/rewards";
import { weekScore } from "@/domain/scoring";
import type { LogicalDate, TimeSettings } from "@/domain/time";
import { weekId as weekIdOf, weekRange } from "@/domain/time";

import { db } from "./db";
import { getMeta, META_KEYS, setMeta } from "./meta";
import type { RepoContext } from "./repos/base";
import { rewardsRepo, settingsRepo } from "./repos";

export type CloseGrantSummary = {
  rewardId: string;
  rewardName: string;
  unitLabel: string;
  units: number;
  /** Unidades que no cupieron en la reserva. */
  lost: number;
  balance: number;
};

export type WeeklyCloseSummary = {
  weekId: string;
  weekPercent: number | null;
  grants: CloseGrantSummary[];
};

/** Semana más antigua que tiene sentido cerrar: la del primer registro. */
async function firstWeek(fallback: LogicalDate, context?: RepoContext): Promise<string> {
  const database = context?.database ?? db();
  const earliest = await database.habit_logs.orderBy("date").first();
  return weekIdOf(earliest?.date ?? fallback);
}

export async function runWeeklyClose(
  params: { today: LogicalDate; settings: TimeSettings },
  context?: RepoContext,
): Promise<WeeklyCloseSummary[]> {
  const database = context?.database ?? db();
  const lastClosed = await getMeta<string | null>(database, META_KEYS.lastClosedWeek, null);
  const pending = weeksPendingClose(
    lastClosed,
    params.today,
    await firstWeek(params.today, context),
  );
  if (pending.length === 0) return [];

  const summaries: WeeklyCloseSummary[] = [];

  for (const id of pending) {
    const { start, end } = weekRange(id);
    const logs = await database.habit_logs.where("date").between(start, end, true, true).toArray();
    const habits = await database.habits.toArray();
    const restDays = await database.rest_days.toArray();

    const score = weekScore(id, {
      habits: habits.filter((habit) => habit.deletedAt === null),
      logs: logs.filter((log) => log.deletedAt === null),
      restDays: restDays.filter((day) => day.deletedAt === null),
      settings: params.settings,
    });

    const result = await rewardsRepo.applyWeeklyClose(
      { weekId: id, weekPercent: score.percent, settings: params.settings },
      context,
    );

    summaries.push({
      weekId: id,
      weekPercent: score.percent,
      grants: result.grants.map((grant) => ({
        rewardId: grant.reward.id,
        rewardName: grant.reward.name,
        unitLabel: grant.reward.unitLabel,
        units: grant.entry.units,
        lost: grant.lost,
        balance: grant.balance,
      })),
    });

    await setMeta(database, META_KEYS.lastClosedWeek, id);
  }

  // Solo se avisa de semanas con algo que contar.
  const worthShowing = summaries.filter(
    (summary) => summary.weekPercent !== null || summary.grants.length > 0,
  );
  if (worthShowing.length > 0) {
    await setMeta(database, META_KEYS.pendingCloseSummary, worthShowing);
  }

  return summaries;
}

/** Vuelve a calcular el grant de una semana ya cerrada (editar el pasado). */
export async function recloseWeek(
  params: { weekId: string; settings: TimeSettings },
  context?: RepoContext,
): Promise<void> {
  const database = context?.database ?? db();
  const { start, end } = weekRange(params.weekId);
  const logs = await database.habit_logs.where("date").between(start, end, true, true).toArray();
  const habits = await database.habits.toArray();
  const restDays = await database.rest_days.toArray();

  const score = weekScore(params.weekId, {
    habits: habits.filter((habit) => habit.deletedAt === null),
    logs: logs.filter((log) => log.deletedAt === null),
    restDays: restDays.filter((day) => day.deletedAt === null),
    settings: params.settings,
  });

  await rewardsRepo.applyWeeklyClose(
    { weekId: params.weekId, weekPercent: score.percent, settings: params.settings },
    context,
  );
}

export async function readPendingCloseSummary(
  context?: RepoContext,
): Promise<WeeklyCloseSummary[]> {
  const database = context?.database ?? db();
  return getMeta<WeeklyCloseSummary[]>(database, META_KEYS.pendingCloseSummary, []);
}

export async function acknowledgeCloseSummary(context?: RepoContext): Promise<void> {
  const database = context?.database ?? db();
  await setMeta(database, META_KEYS.pendingCloseSummary, []);
}

/**
 * Tras tocar un día de una semana ya cerrada, recalcula su grant (SPEC §6.2:
 * "editar el pasado recalcula el grant de esa semana"). Si la fecha es de la
 * semana en curso no hay nada que hacer: esa semana aún no se cerró.
 */
export async function recloseWeekOf(
  params: { date: LogicalDate; today: LogicalDate; settings?: TimeSettings },
  context?: RepoContext,
): Promise<void> {
  const id = weekIdOf(params.date);
  if (id === weekIdOf(params.today)) return;

  const database = context?.database ?? db();
  const lastClosed = await getMeta<string | null>(database, META_KEYS.lastClosedWeek, null);
  if (lastClosed === null || id > lastClosed) return;

  const settings = params.settings ?? (await settingsRepo.read(context));
  if (!settings) return;
  await recloseWeek(
    { weekId: id, settings: { timezone: settings.timezone, dayStartHour: settings.dayStartHour } },
    context,
  );
}
