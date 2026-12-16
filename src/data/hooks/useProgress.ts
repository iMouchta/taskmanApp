/**
 * Datos de la pantalla de progreso (SPEC §11.4).
 *
 * Una sola consulta viva arma todo: tendencias, estadísticas por hábito,
 * hábitos malos y tareas. Así la pantalla no dispara doce `useLiveQuery` que
 * recorren la base por separado.
 */
import { useLiveQuery } from "dexie-react-hooks";

import { indexLogs, isActive, restDaySet, versionAt } from "@/domain/habits";
import type { Habit, HabitLog, RestDay, Reward, RewardLedgerEntry, Task } from "@/domain/schemas";
import {
  dayScores,
  fulfillmentRate,
  weekdayPerformance,
  weekScore,
  type DayScore,
} from "@/domain/scoring";
import { habitStreak, quitMetrics, type QuitMetrics, type Streak } from "@/domain/streaks";
import {
  addDays,
  eachDay,
  logicalDate,
  weekId as weekIdOf,
  weekRange,
  type LogicalDate,
  type TimeSettings,
} from "@/domain/time";

import { db } from "../db";

export type HabitStats = {
  habit: Habit;
  /** Tasa de cumplimiento en la ventana mirada. */
  rate: number | null;
  due: number;
  done: number;
  streak: Streak;
  /** Día de la semana con peor cumplimiento, si hay datos suficientes. */
  worstWeekday: { weekday: number; rate: number } | null;
};

export type QuitStats = {
  habit: Habit;
  metrics: QuitMetrics;
  /** Unidades por semana: caídas cubiertas, no cubiertas y ganadas. */
  weeks: Array<{ weekId: string; covered: number; uncovered: number; earned: number }>;
  totalUncovered: number;
};

export type ProgressData = {
  /** Últimos 30 días lógicos. */
  daily: DayScore[];
  /** Últimas 12 semanas, de la más antigua a la actual. */
  weekly: Array<{ weekId: string; percent: number | null }>;
  habits: HabitStats[];
  quits: QuitStats[];
  /** Tareas completadas por semana, mismas 12 semanas. */
  tasksByWeek: Array<{ weekId: string; completed: number }>;
};

const DAILY_DAYS = 30;
const WEEKS = 12;

export function useProgress(
  today: LogicalDate | null,
  settings: TimeSettings | null,
): ProgressData | undefined {
  return useLiveQuery(async () => {
    if (!today || !settings) return undefined;
    return buildProgress(today, settings, {
      habits: await liveHabits(),
      logs: await liveRows<HabitLog>("habit_logs"),
      restDays: await liveRows<RestDay>("rest_days"),
      tasks: await liveRows<Task>("tasks"),
      rewards: await liveRows<Reward>("rewards"),
      ledger: await liveRows<RewardLedgerEntry>("reward_ledger"),
    });
  }, [today, settings?.timezone, settings?.dayStartHour]);
}

async function liveHabits(): Promise<Habit[]> {
  const habits = await db().habits.toArray();
  return habits
    .filter((habit) => habit.deletedAt === null)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

async function liveRows<T extends { deletedAt: number | null }>(
  table: "habit_logs" | "rest_days" | "tasks" | "rewards" | "reward_ledger",
): Promise<T[]> {
  const rows = (await db()[table].toArray()) as unknown as T[];
  return rows.filter((row) => row.deletedAt === null);
}

/**
 * Puro: recibe los datos y el "ahora" ya resuelto, así el test puede llamarlo
 * sin IndexedDB.
 */
export function buildProgress(
  today: LogicalDate,
  settings: TimeSettings,
  data: {
    habits: Habit[];
    logs: HabitLog[];
    restDays: RestDay[];
    tasks: Task[];
    rewards: Reward[];
    ledger: RewardLedgerEntry[];
  },
): ProgressData {
  const index = indexLogs(data.logs);
  const rests = restDaySet(data.restDays);
  const scoring = { habits: data.habits, logs: index, restDays: rests, settings };

  const from = addDays(today, -(DAILY_DAYS - 1));
  const daily = dayScores(from, today, scoring);

  // Semanas de la más antigua a la actual.
  const weekIds: string[] = [];
  for (let offset = WEEKS - 1; offset >= 0; offset -= 1) {
    weekIds.push(weekIdOf(addDays(today, -offset * 7)));
  }
  const weekly = weekIds.map((id) => ({ weekId: id, percent: weekScore(id, scoring).percent }));

  const window = { from: addDays(today, -89), to: today };
  const habits: HabitStats[] = [];
  const quits: QuitStats[] = [];

  for (const habit of data.habits) {
    if (habit.polarity === "quit") {
      quits.push(buildQuitStats(habit, today, weekIds, data, index, rests, settings));
      continue;
    }
    // Un hábito que aún no existía en la ventana no aporta estadísticas.
    if (!isActive(habit, today, settings) && !isActive(habit, window.from, settings)) continue;

    const rate = fulfillmentRate(habit, window.from, window.to, scoring);
    const buckets = weekdayPerformance(habit, window.from, window.to, scoring);
    const measured = buckets.filter((bucket) => bucket.due >= 3 && bucket.rate !== null);
    const worst = measured.sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))[0];

    habits.push({
      habit,
      rate: rate.rate,
      due: rate.due,
      done: rate.done,
      streak: habitStreak(habit, today, {
        habits: data.habits,
        logs: index,
        restDays: rests,
        settings,
      }),
      worstWeekday:
        worst && worst.rate !== null && worst.rate < 100
          ? { weekday: worst.weekday, rate: worst.rate }
          : null,
    });
  }

  const tasksByWeek = weekIds.map((id) => {
    const { start, end } = weekRange(id);
    const completed = data.tasks.filter((task) => {
      if (task.status !== "completed" || task.completedAt === null) return false;
      const date = logicalDate(task.completedAt, settings.timezone, settings.dayStartHour);
      return date >= start && date <= end;
    }).length;
    return { weekId: id, completed };
  });

  return { daily, weekly, habits, quits, tasksByWeek };
}

function buildQuitStats(
  habit: Habit,
  today: LogicalDate,
  weekIds: string[],
  data: { habits: Habit[]; rewards: Reward[]; ledger: RewardLedgerEntry[] },
  index: ReturnType<typeof indexLogs>,
  rests: Set<LogicalDate>,
  settings: TimeSettings,
): QuitStats {
  const weeks = weekIds.map((id) => {
    const { start, end } = weekRange(id);
    let covered = 0;
    let uncovered = 0;

    for (const date of eachDay(start, end)) {
      if (!isActive(habit, date, settings)) continue;
      for (const entry of index.forHabitOn(habit.id, date)) {
        const units = entry.value;
        const paid = Math.min(entry.coveredUnits, units);
        covered += paid;
        uncovered += Math.max(0, units - paid);
      }
    }

    // Unidades ganadas: lo que el cierre semanal concedió en las recompensas
    // atadas a este hábito, que es lo que permite cubrir sus caídas.
    const linked = new Set(
      data.rewards.filter((reward) => reward.linkedHabitId === habit.id).map((reward) => reward.id),
    );
    const earned = data.ledger
      .filter((entry) => entry.kind === "grant" && entry.weekId === id && linked.has(entry.rewardId))
      .reduce((total, entry) => total + entry.units, 0);

    return { weekId: id, covered, uncovered, earned };
  });

  return {
    habit,
    metrics: quitMetrics(habit, today, {
      habits: data.habits,
      logs: index,
      restDays: rests,
      settings,
    }),
    weeks,
    totalUncovered: weeks.reduce((total, week) => total + week.uncovered, 0),
  };
}

/** El hábito tiene medida de cantidad: su unidad se muestra en los textos. */
export function quitUnitLabel(habit: Habit, date: LogicalDate): string {
  const measure = versionAt(habit, date)?.measure;
  return measure?.kind === "count" ? measure.unit : "caídas";
}
