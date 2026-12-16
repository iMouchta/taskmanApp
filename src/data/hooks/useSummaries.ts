/**
 * Resúmenes (SPEC §9.2 y §11.4).
 *
 * Las pantallas y las notificaciones comparten los mismos cálculos: todo sale
 * de `src/domain/summaries.ts`, aquí solo se junta lo que hay en la base.
 */
import { useLiveQuery } from "dexie-react-hooks";

import type { Habit } from "@/domain/schemas";
import {
  dailySummary,
  monthlySummary,
  weeklyClose,
  weeklyPreview,
  type DailySummary,
  type MonthlySummary,
  type SummaryInput,
  type WeeklyClose,
  type WeeklyPreview,
} from "@/domain/summaries";
import {
  monthRange,
  weekRange,
  type LogicalDate,
  type TimeSettings,
} from "@/domain/time";

import { db } from "../db";

/** Todo lo que piden los resúmenes, sin borrados. */
async function summaryInput(settings: TimeSettings): Promise<SummaryInput> {
  const database = db();
  const alive = <T extends { deletedAt: number | null }>(rows: T[]): T[] =>
    rows.filter((row) => row.deletedAt === null);

  const [habits, logs, restDays, tasks, rewards, ledger, accounts, transactions] =
    await Promise.all([
      database.habits.toArray(),
      database.habit_logs.toArray(),
      database.rest_days.toArray(),
      database.tasks.toArray(),
      database.rewards.toArray(),
      database.reward_ledger.toArray(),
      database.accounts.toArray(),
      database.transactions.toArray(),
    ]);

  return {
    habits: alive(habits).sort((a: Habit, b: Habit) => a.order - b.order),
    logs: alive(logs),
    restDays: alive(restDays),
    tasks: alive(tasks),
    rewards: alive(rewards),
    ledger: alive(ledger),
    accounts: alive(accounts),
    transactions: alive(transactions),
    settings,
  };
}

export function useDailySummary(
  date: LogicalDate | null,
  settings: TimeSettings | null,
): DailySummary | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings) return undefined;
    return dailySummary(date, await summaryInput(settings));
  }, [date, settings?.timezone, settings?.dayStartHour]);
}

export function useWeeklyPreview(
  date: LogicalDate | null,
  settings: TimeSettings | null,
): WeeklyPreview | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings) return undefined;
    return weeklyPreview(date, await summaryInput(settings));
  }, [date, settings?.timezone, settings?.dayStartHour]);
}

export function useWeeklyCloseSummary(
  weekId: string | null,
  settings: TimeSettings | null,
): WeeklyClose | undefined {
  return useLiveQuery(async () => {
    if (!weekId || !settings) return undefined;
    return weeklyClose(weekId, await summaryInput(settings));
  }, [weekId, settings?.timezone, settings?.dayStartHour]);
}

export function useMonthlySummary(
  monthId: string | null,
  settings: TimeSettings | null,
): MonthlySummary | undefined {
  return useLiveQuery(async () => {
    if (!monthId || !settings) return undefined;
    return monthlySummary(monthId, await summaryInput(settings));
  }, [monthId, settings?.timezone, settings?.dayStartHour]);
}

/** Rango de un periodo, para los enlaces entre resúmenes. */
export function rangeOfWeek(weekId: string): { start: LogicalDate; end: LogicalDate } {
  return weekRange(weekId);
}

export function rangeOfMonth(monthId: string): { start: LogicalDate; end: LogicalDate } {
  return monthRange(monthId);
}
