import { useLiveQuery } from "dexie-react-hooks";

import { activeHabits, dayProgress, indexLogs, isDue, perWeekProgress, restDaySet } from "@/domain/habits";
import type { Habit, HabitLog, RestDay } from "@/domain/schemas";
import {
  dayScore,
  dayScores,
  fulfillmentRate,
  projection,
  weekdayPerformance,
  weekScore,
  type DayScore,
  type WeekProjection,
  type WeekScore,
} from "@/domain/scoring";
import { globalStreak, habitStreak, quitMetrics, type QuitMetrics, type Streak } from "@/domain/streaks";
import {
  addDays,
  eachDay,
  weekRange,
  weekRangeOf,
  type LogicalDate,
  type TimeSettings,
} from "@/domain/time";

import { db } from "../db";

async function liveHabits(): Promise<Habit[]> {
  const habits = await db().habits.toArray();
  return habits
    .filter((habit) => habit.deletedAt === null)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

async function liveLogsIn(from: LogicalDate, to: LogicalDate): Promise<HabitLog[]> {
  const logs = await db().habit_logs.where("date").between(from, to, true, true).toArray();
  return logs.filter((log) => log.deletedAt === null);
}

async function liveRestDays(): Promise<RestDay[]> {
  const days = await db().rest_days.toArray();
  return days.filter((day) => day.deletedAt === null);
}

export function useHabits(): Habit[] | undefined {
  return useLiveQuery(liveHabits, []);
}

/** Hábitos que cuentan en una fecha (ya nacidos, no archivados, no borrados). */
export function useActiveHabits(
  date: LogicalDate | null,
  settings: TimeSettings | null,
): Habit[] | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings) return undefined;
    return activeHabits(await liveHabits(), date, settings);
  }, [date, settings?.timezone, settings?.dayStartHour]);
}

export type HabitDayState = {
  habit: Habit;
  due: boolean;
  value: number;
  credit: number;
  uncovered: number;
  covered: number;
  perWeek: { done: number; target: number; remaining: number } | null;
};

/** Lo que Hoy necesita de cada hábito: si toca, cuánto lleva y qué falta. */
export function useHabitsForDay(
  date: LogicalDate | null,
  settings: TimeSettings | null,
): HabitDayState[] | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings) return undefined;

    const habits = activeHabits(await liveHabits(), date, settings);
    const rests = restDaySet(await liveRestDays());
    // La semana en curso hasta hoy: es la ventana de las metas `perWeek`.
    const weekStart = weekRangeOf(date).start;
    const logs = await liveLogsIn(weekStart, date);
    const index = indexLogs(logs);
    const isRestDay = rests.has(date);
    const weekDates = eachDay(weekStart, date);

    return habits.map((habit) => {
      const progress = dayProgress(habit, date, index.forHabitOn(habit.id, date));
      return {
        habit,
        due: isDue(habit, date, { isRestDay, settings }),
        value: progress.value,
        credit: progress.credit,
        uncovered: progress.uncovered,
        covered: progress.covered,
        perWeek:
          habit.polarity === "build" ? perWeekProgress(habit, weekDates, index, settings) : null,
      } satisfies HabitDayState;
    });
  }, [date, settings?.timezone, settings?.dayStartHour]);
}

export function useDayScore(
  date: LogicalDate | null,
  settings: TimeSettings | null,
): DayScore | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings) return undefined;
    return dayScore(date, {
      habits: await liveHabits(),
      logs: await liveLogsIn(date, date),
      restDays: await liveRestDays(),
      settings,
    });
  }, [date, settings?.timezone, settings?.dayStartHour]);
}

/** Puntajes de un rango: alimenta el heatmap y las rachas. */
export function useDayScores(
  from: LogicalDate | null,
  to: LogicalDate | null,
  settings: TimeSettings | null,
): DayScore[] | undefined {
  return useLiveQuery(async () => {
    if (!from || !to || !settings) return undefined;
    return dayScores(from, to, {
      habits: await liveHabits(),
      logs: await liveLogsIn(from, to),
      restDays: await liveRestDays(),
      settings,
    });
  }, [from, to, settings?.timezone, settings?.dayStartHour]);
}

/** Puntajes de un solo hábito: el heatmap filtrado por hábito (SPEC §11.3). */
export function useHabitDayScores(
  habitId: string | null,
  from: LogicalDate | null,
  to: LogicalDate | null,
  settings: TimeSettings | null,
): DayScore[] | undefined {
  return useLiveQuery(async () => {
    if (!habitId || !from || !to || !settings) return undefined;
    const habit = (await liveHabits()).find((candidate) => candidate.id === habitId);
    if (!habit) return undefined;
    const logs = await db().habit_logs.where("habitId").equals(habitId).toArray();
    return dayScores(from, to, {
      habits: [habit],
      logs: logs.filter((log) => log.deletedAt === null),
      restDays: await liveRestDays(),
      settings,
    });
  }, [habitId, from, to, settings?.timezone, settings?.dayStartHour]);
}

export function useWeekScore(
  weekId: string | null,
  settings: TimeSettings | null,
): WeekScore | undefined {
  return useLiveQuery(async () => {
    if (!weekId || !settings) return undefined;
    const { start, end } = weekRange(weekId);
    return weekScore(weekId, {
      habits: await liveHabits(),
      logs: await liveLogsIn(start, end),
      restDays: await liveRestDays(),
      settings,
    });
  }, [weekId, settings?.timezone, settings?.dayStartHour]);
}

/** Qué falta para llegar al objetivo de la semana en curso (SPEC §5.2). */
export function useWeekProjection(
  date: LogicalDate | null,
  targetPercent: number | null,
  settings: TimeSettings | null,
): WeekProjection | undefined {
  return useLiveQuery(async () => {
    if (!date || targetPercent === null || !settings) return undefined;
    const { start, end } = weekRangeOf(date);
    return projection(date, targetPercent, {
      habits: await liveHabits(),
      logs: await liveLogsIn(start, end),
      restDays: await liveRestDays(),
      settings,
    });
  }, [date, targetPercent, settings?.timezone, settings?.dayStartHour]);
}

/** Tasa de cumplimiento de un hábito en un rango (SPEC §11.2). */
export function useHabitRate(
  habitId: string | null,
  from: LogicalDate | null,
  to: LogicalDate | null,
  settings: TimeSettings | null,
): { due: number; done: number; rate: number | null } | undefined {
  return useLiveQuery(async () => {
    if (!habitId || !from || !to || !settings) return undefined;
    const habit = (await liveHabits()).find((candidate) => candidate.id === habitId);
    if (!habit) return undefined;
    return fulfillmentRate(habit, from, to, {
      habits: [habit],
      logs: await liveLogsIn(from, to),
      restDays: await liveRestDays(),
      settings,
    });
  }, [habitId, from, to, settings?.timezone, settings?.dayStartHour]);
}

/** Cumplimiento por día de la semana, para ver dónde se falla (SPEC §11.2). */
export function useWeekdayPerformance(
  habitId: string | null,
  from: LogicalDate | null,
  to: LogicalDate | null,
  settings: TimeSettings | null,
) {
  return useLiveQuery(async () => {
    if (!habitId || !from || !to || !settings) return undefined;
    const habit = (await liveHabits()).find((candidate) => candidate.id === habitId);
    if (!habit) return undefined;
    return weekdayPerformance(habit, from, to, {
      habits: [habit],
      logs: await liveLogsIn(from, to),
      restDays: await liveRestDays(),
      settings,
    });
  }, [habitId, from, to, settings?.timezone, settings?.dayStartHour]);
}

/** Racha global: días seguidos por encima del umbral de Ajustes (SPEC §5.4). */
export function useGlobalStreak(
  date: LogicalDate | null,
  settings: TimeSettings | null,
  threshold: number | null,
  historyDays = 180,
): Streak | undefined {
  return useLiveQuery(async () => {
    if (!date || !settings || threshold === null) return undefined;
    const from = addDays(date, -(historyDays - 1));
    const scores = dayScores(from, date, {
      habits: await liveHabits(),
      logs: await liveLogsIn(from, date),
      restDays: await liveRestDays(),
      settings,
    });
    return globalStreak(scores, threshold, date);
  }, [date, threshold, historyDays, settings?.timezone, settings?.dayStartHour]);
}

export function useHabitStreak(
  habitId: string | null,
  date: LogicalDate | null,
  settings: TimeSettings | null,
): Streak | undefined {
  return useLiveQuery(async () => {
    if (!habitId || !date || !settings) return undefined;
    const habits = await liveHabits();
    const habit = habits.find((candidate) => candidate.id === habitId);
    if (!habit) return undefined;
    const logs = await db().habit_logs.where("habitId").equals(habitId).toArray();
    return habitStreak(habit, date, {
      habits,
      logs: logs.filter((log) => log.deletedAt === null),
      restDays: await liveRestDays(),
      settings,
    });
  }, [habitId, date, settings?.timezone, settings?.dayStartHour]);
}

export function useQuitMetrics(
  habitId: string | null,
  date: LogicalDate | null,
  settings: TimeSettings | null,
): QuitMetrics | undefined {
  return useLiveQuery(async () => {
    if (!habitId || !date || !settings) return undefined;
    const habits = await liveHabits();
    const habit = habits.find((candidate) => candidate.id === habitId);
    if (!habit) return undefined;
    const logs = await db().habit_logs.where("habitId").equals(habitId).toArray();
    return quitMetrics(habit, date, {
      habits,
      logs: logs.filter((log) => log.deletedAt === null),
      restDays: await liveRestDays(),
      settings,
    });
  }, [habitId, date, settings?.timezone, settings?.dayStartHour]);
}

export function useRestDays(): RestDay[] | undefined {
  return useLiveQuery(liveRestDays, []);
}
