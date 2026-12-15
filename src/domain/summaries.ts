/**
 * Resúmenes — SPEC §9.2.
 *
 * Calcula los datos y redacta los textos (en español, breves y sin culpa) que
 * usan tanto las notificaciones como las pantallas `/resumen/*`.
 */
import {
  dayProgress,
  indexLogs,
  isActive,
  isDue,
  perWeekProgress,
  restDaySet,
  uncoveredUnits,
  versionAt,
  type LogIndex,
} from "./habits";
import { rangeTotals } from "./money";
import type {
  Account,
  Habit,
  HabitLog,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Task,
  Transaction,
} from "./schemas";
import { dayScore, dayScores, weekScore, type DayScore, type WeekScore } from "./scoring";
import { nextTier, replayLedger, unitsForPercent } from "./rewards";
import { globalStreak, quitMetrics } from "./streaks";
import { isOverdue, taskViews } from "./tasks";
import {
  addDays,
  eachDay,
  formatMonth,
  formatWeek,
  monthRange,
  weekId as weekIdOfDate,
  weekRangeOf,
  type LogicalDate,
  type TimeSettings,
} from "./time";

export type SummaryInput = {
  habits: Habit[];
  logs: HabitLog[] | LogIndex;
  restDays: RestDay[] | Set<LogicalDate>;
  tasks: Task[];
  rewards: Reward[];
  ledger: RewardLedgerEntry[];
  accounts: Account[];
  transactions: Transaction[];
  settings: TimeSettings;
};

type Resolved = Omit<SummaryInput, "logs" | "restDays"> & {
  index: LogIndex;
  rests: Set<LogicalDate>;
};

function resolve(input: SummaryInput): Resolved {
  return {
    ...input,
    index: Array.isArray(input.logs) ? indexLogs(input.logs) : input.logs,
    rests: input.restDays instanceof Set ? input.restDays : restDaySet(input.restDays),
  };
}

function scoringInput(resolved: Resolved) {
  return {
    habits: resolved.habits,
    logs: resolved.index,
    restDays: resolved.rests,
    settings: resolved.settings,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Porcentaje legible: "86 %" o "64,9 %". */
export function formatPercent(percent: number | null): string {
  if (percent === null) return "—";
  const rounded = round1(percent);
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${text} %`;
}

/** "1 cigarrillo" / "2 cigarrillos". */
export function formatUnits(units: number, unitLabel: string): string {
  if (units === 1) return `1 ${unitLabel}`;
  const plural = unitLabel.endsWith("s") ? unitLabel : `${unitLabel}s`;
  return `${units} ${plural}`;
}

/* -------------------------------------------------------------------------- */
/* Resumen diario                                                              */
/* -------------------------------------------------------------------------- */

export type PendingHabit = { habitId: string; name: string };

export type DailySummary = {
  date: LogicalDate;
  score: DayScore;
  pendingHabits: PendingHabit[];
  pendingCount: number;
  /** Caídas del día por hábito malo. */
  falls: Array<{ habitId: string; name: string; units: number; uncovered: number }>;
  tomorrowTaskCount: number;
  overdueTaskCount: number;
  text: string;
};

/** Resumen diario de las 21:30 (SPEC §9.2). */
export function dailySummary(date: LogicalDate, input: SummaryInput): DailySummary {
  const resolved = resolve(input);
  const score = dayScore(date, scoringInput(resolved));
  const isRest = resolved.rests.has(date);

  const pendingHabits: PendingHabit[] = [];
  const falls: DailySummary["falls"] = [];
  const weekDates = eachDay(...weekTuple(date));

  for (const habit of resolved.habits) {
    if (!isActive(habit, date, resolved.settings)) continue;
    const logs = resolved.index.forHabitOn(habit.id, date);

    if (habit.polarity === "quit") {
      const progress = dayProgress(habit, date, logs);
      if (progress.value > 0) {
        falls.push({
          habitId: habit.id,
          name: habit.name,
          units: progress.value,
          uncovered: uncoveredUnits(logs),
        });
      }
      continue;
    }

    const version = versionAt(habit, date);
    if (!version) continue;

    if (version.schedule.type === "perWeek") {
      const progress = perWeekProgress(habit, weekDates, resolved.index, resolved.settings);
      if (progress.remaining > 0 && logs.length === 0) {
        pendingHabits.push({ habitId: habit.id, name: habit.name });
      }
      continue;
    }

    if (!isDue(habit, date, { isRestDay: isRest, settings: resolved.settings })) continue;
    const progress = dayProgress(habit, date, logs);
    if (progress.credit < 1) pendingHabits.push({ habitId: habit.id, name: habit.name });
  }

  const views = taskViews(resolved.tasks, date);
  const tomorrow = addDays(date, 1);
  const tomorrowTaskCount = resolved.tasks.filter(
    (task) =>
      task.deletedAt === null &&
      (task.status === "pending" || task.status === "in_progress") &&
      (task.scheduledDate === tomorrow || task.dueDate === tomorrow),
  ).length;
  const overdueTaskCount = views.today.filter((task) => isOverdue(task, date)).length;

  return {
    date,
    score,
    pendingHabits,
    pendingCount: pendingHabits.length,
    falls,
    tomorrowTaskCount,
    overdueTaskCount,
    text: dailySummaryText({
      score,
      pendingHabits,
      falls,
      tomorrowTaskCount,
      isRest,
    }),
  };
}

function weekTuple(date: LogicalDate): [LogicalDate, LogicalDate] {
  const { start, end } = weekRangeOf(date);
  return [start, end];
}

function dailySummaryText(params: {
  score: DayScore;
  pendingHabits: PendingHabit[];
  falls: DailySummary["falls"];
  tomorrowTaskCount: number;
  isRest: boolean;
}): string {
  const parts: string[] = [];

  if (params.isRest) parts.push("Día de descanso.");
  if (params.score.percent !== null) parts.push(`Hoy vas ${formatPercent(params.score.percent)}.`);

  if (params.pendingHabits.length > 0) {
    const names = params.pendingHabits.slice(0, 3).map((habit) => habit.name);
    const rest = params.pendingHabits.length - names.length;
    const list = names.join(", ") + (rest > 0 ? ` y ${rest} más` : "");
    parts.push(`Queda: ${list}.`);
  } else if (params.score.percent !== null) {
    parts.push("Hábitos al día.");
  }

  const uncovered = params.falls.reduce((total, fall) => total + fall.uncovered, 0);
  if (uncovered > 0) parts.push(`${uncovered} sin cubrir.`);

  if (params.tomorrowTaskCount > 0) {
    parts.push(
      params.tomorrowTaskCount === 1
        ? "Mañana tienes 1 tarea."
        : `Mañana tienes ${params.tomorrowTaskCount} tareas.`,
    );
  }

  return parts.join(" ");
}

/* -------------------------------------------------------------------------- */
/* Resumen matinal                                                             */
/* -------------------------------------------------------------------------- */

export type MorningSummary = {
  date: LogicalDate;
  dueHabits: PendingHabit[];
  todayTaskCount: number;
  overdueTaskCount: number;
  text: string;
};

/** Resumen matinal de las 08:00, desactivado por defecto (SPEC §9.2). */
export function morningSummary(date: LogicalDate, input: SummaryInput): MorningSummary {
  const resolved = resolve(input);
  const isRest = resolved.rests.has(date);
  const dueHabits: PendingHabit[] = [];

  for (const habit of resolved.habits) {
    if (!isActive(habit, date, resolved.settings)) continue;
    if (habit.polarity === "quit") continue;
    const version = versionAt(habit, date);
    if (!version) continue;
    if (version.schedule.type === "perWeek") {
      const progress = perWeekProgress(
        habit,
        eachDay(...weekTuple(date)),
        resolved.index,
        resolved.settings,
      );
      if (progress.remaining > 0) dueHabits.push({ habitId: habit.id, name: habit.name });
      continue;
    }
    if (isDue(habit, date, { isRestDay: isRest, settings: resolved.settings })) {
      dueHabits.push({ habitId: habit.id, name: habit.name });
    }
  }

  const views = taskViews(resolved.tasks, date);
  const overdueTaskCount = views.today.filter((task) => isOverdue(task, date)).length;
  const todayTaskCount = views.today.length;

  const parts: string[] = [];
  if (isRest) parts.push("Hoy es día de descanso.");
  parts.push(
    dueHabits.length === 0
      ? "Sin hábitos pendientes."
      : `${dueHabits.length} ${dueHabits.length === 1 ? "hábito" : "hábitos"} hoy.`,
  );
  if (todayTaskCount > 0) {
    parts.push(`${todayTaskCount} ${todayTaskCount === 1 ? "tarea" : "tareas"}.`);
  }
  if (overdueTaskCount > 0) {
    parts.push(`${overdueTaskCount} ${overdueTaskCount === 1 ? "vencida" : "vencidas"}.`);
  }

  return {
    date,
    dueHabits,
    todayTaskCount,
    overdueTaskCount,
    text: parts.join(" "),
  };
}

/* -------------------------------------------------------------------------- */
/* Resúmenes semanales                                                         */
/* -------------------------------------------------------------------------- */

export type WeeklyPreview = {
  weekId: string;
  score: WeekScore;
  /** Qué falta para el siguiente tier de cada recompensa. */
  nextTiers: Array<{ rewardId: string; name: string; units: number; missingPercent: number }>;
  text: string;
};

/** Previa del domingo 20:00 (SPEC §9.2). */
export function weeklyPreview(date: LogicalDate, input: SummaryInput): WeeklyPreview {
  const resolved = resolve(input);
  const score = weekScore(weekIdFor(date), scoringInput(resolved));
  const nextTiers: WeeklyPreview["nextTiers"] = [];

  for (const reward of resolved.rewards) {
    if (!reward.active || reward.deletedAt !== null) continue;
    const upcoming = nextTier(reward.tiers, score.percent);
    if (upcoming) {
      nextTiers.push({
        rewardId: reward.id,
        name: reward.name,
        units: upcoming.tier.units,
        missingPercent: round1(upcoming.missingPercent),
      });
    }
  }

  const parts = [`${formatWeek(score.weekId)}: vas ${formatPercent(score.percent)}.`];
  const closest = nextTiers.sort((a, b) => a.missingPercent - b.missingPercent)[0];
  if (closest) {
    parts.push(
      `Te faltan ${formatPercent(closest.missingPercent)} para ${formatUnits(
        closest.units,
        unitLabelOf(resolved.rewards, closest.rewardId),
      )}.`,
    );
  } else if (score.percent !== null) {
    parts.push("Ya tienes el mejor tier.");
  }

  return { weekId: score.weekId, score, nextTiers, text: parts.join(" ") };
}

function unitLabelOf(rewards: Reward[], rewardId: string): string {
  return rewards.find((reward) => reward.id === rewardId)?.unitLabel ?? "unidad";
}

function weekIdFor(date: LogicalDate): string {
  return weekIdOfDate(date);
}

export type WeeklyClose = {
  weekId: string;
  score: WeekScore;
  grants: Array<{ rewardId: string; name: string; units: number; balance: number }>;
  bestHabit: { habitId: string; name: string; percent: number } | null;
  worstHabit: { habitId: string; name: string; percent: number } | null;
  text: string;
};

/** Cierre del lunes 08:00 (SPEC §6.2 y §9.2). */
export function weeklyClose(weekId: string, input: SummaryInput): WeeklyClose {
  const resolved = resolve(input);
  const score = weekScore(weekId, scoringInput(resolved));

  const grants: WeeklyClose["grants"] = [];
  for (const reward of resolved.rewards) {
    if (!reward.active || reward.deletedAt !== null) continue;
    const units = unitsForPercent(reward.tiers, score.percent);
    const balance = replayLedger(reward.id, resolved.ledger, {
      maxStock: reward.maxStock,
    }).balance;
    grants.push({ rewardId: reward.id, name: reward.name, units, balance });
  }

  const ranked = score.byHabit
    .filter((habit) => habit.percent !== null)
    .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];

  const parts = [`${formatWeek(weekId)}: ${formatPercent(score.percent)}.`];
  const earned = grants.filter((grant) => grant.units > 0);
  if (earned.length > 0) {
    const first = earned[0]!;
    parts.push(
      `Ganaste ${formatUnits(first.units, unitLabelOf(resolved.rewards, first.rewardId))}.`,
    );
    parts.push(`Reserva: ${first.balance}.`);
  } else {
    parts.push("Esta vez no hubo recompensa.");
  }

  return {
    weekId,
    score,
    grants,
    bestHabit:
      best && best.percent !== null
        ? { habitId: best.habitId, name: best.name, percent: round1(best.percent) }
        : null,
    worstHabit:
      worst && worst.percent !== null && ranked.length > 1
        ? { habitId: worst.habitId, name: worst.name, percent: round1(worst.percent) }
        : null,
    text: parts.join(" "),
  };
}

/* -------------------------------------------------------------------------- */
/* Resumen mensual                                                             */
/* -------------------------------------------------------------------------- */

export type MonthlySummary = {
  monthId: string;
  averagePercent: number | null;
  bestWeek: { weekId: string; percent: number } | null;
  /** Tasa de cumplimiento por hábito bueno. */
  habitRates: Array<{ habitId: string; name: string; percent: number | null }>;
  /** Días limpios por hábito malo. */
  cleanDays: Array<{ habitId: string; name: string; days: number }>;
  restDaysUsed: number;
  finance: { income: number; expense: number; net: number };
  text: string;
};

/** Resumen mensual del día 1 a las 09:00 (SPEC §9.2). */
export function monthlySummary(monthId: string, input: SummaryInput): MonthlySummary {
  const resolved = resolve(input);
  const { start, end } = monthRange(monthId);
  const scores = dayScores(start, end, scoringInput(resolved));

  const scored = scores.filter((score) => score.percent !== null);
  const averagePercent =
    scored.length > 0
      ? round1(scored.reduce((total, score) => total + (score.percent ?? 0), 0) / scored.length)
      : null;

  const weekIds = new Set<string>();
  for (const date of eachDay(start, end)) weekIds.add(weekIdOfDate(date));
  let bestWeek: MonthlySummary["bestWeek"] = null;
  for (const id of weekIds) {
    const week = weekScore(id, scoringInput(resolved));
    if (week.percent === null) continue;
    if (!bestWeek || week.percent > bestWeek.percent) {
      bestWeek = { weekId: id, percent: round1(week.percent) };
    }
  }

  const habitRates: MonthlySummary["habitRates"] = [];
  const cleanDays: MonthlySummary["cleanDays"] = [];
  for (const habit of resolved.habits) {
    if (habit.deletedAt !== null) continue;
    if (habit.polarity === "quit") {
      const metrics = quitMetrics(habit, end, {
        habits: resolved.habits,
        logs: resolved.index,
        restDays: resolved.rests,
        settings: resolved.settings,
      });
      cleanDays.push({ habitId: habit.id, name: habit.name, days: metrics.cleanDays });
      continue;
    }
    const monthWeeks = [...weekIds].map((id) => weekScore(id, scoringInput(resolved)));
    const expected = monthWeeks.reduce(
      (total, week) => total + (week.byHabit.find((h) => h.habitId === habit.id)?.expected ?? 0),
      0,
    );
    const points = monthWeeks.reduce(
      (total, week) => total + (week.byHabit.find((h) => h.habitId === habit.id)?.points ?? 0),
      0,
    );
    habitRates.push({
      habitId: habit.id,
      name: habit.name,
      percent: expected > 0 ? round1(Math.min(100, (points / expected) * 100)) : null,
    });
  }

  const restDaysUsed = [...resolved.rests].filter((date) => date >= start && date <= end).length;
  const finance = rangeTotals(resolved.transactions, start, end);

  const parts = [`${formatMonth(monthId)}: promedio ${formatPercent(averagePercent)}.`];
  if (bestWeek)
    parts.push(
      `Mejor semana: ${formatWeek(bestWeek.weekId)} (${formatPercent(bestWeek.percent)}).`,
    );
  if (restDaysUsed > 0) {
    parts.push(`${restDaysUsed} ${restDaysUsed === 1 ? "día" : "días"} de descanso.`);
  }

  return {
    monthId,
    averagePercent,
    bestWeek,
    habitRates: habitRates.sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1)),
    cleanDays,
    restDaysUsed,
    finance,
    text: parts.join(" "),
  };
}

/* -------------------------------------------------------------------------- */
/* Cabecera de Hoy                                                             */
/* -------------------------------------------------------------------------- */

export type TodayHeader = {
  date: LogicalDate;
  score: DayScore;
  streak: { current: number; best: number };
};

/** Datos de la cabecera de la pantalla Hoy (SPEC §11.1). */
export function todayHeader(
  date: LogicalDate,
  globalStreakThreshold: number,
  input: SummaryInput,
  historyDays = 180,
): TodayHeader {
  const resolved = resolve(input);
  const from = addDays(date, -historyDays);
  const scores = dayScores(from, date, scoringInput(resolved));
  const score = scores[scores.length - 1]!;
  return {
    date,
    score,
    streak: globalStreak(scores, globalStreakThreshold, date),
  };
}
