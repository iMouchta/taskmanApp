/**
 * Puntaje — SPEC §5.
 *
 * Puro y compartido por cliente, servidor y scheduler. El "hoy" entra siempre
 * como parámetro: aquí no se lee el reloj.
 */
import {
  dayProgress,
  indexLogs,
  isActive,
  isDue,
  perWeekCountingDates,
  restDaySet,
  versionAt,
  weightOf,
  type LogIndex,
} from "./habits";
import type { Habit, HabitLog, RestDay } from "./schemas";
import {
  eachDay,
  isoWeekday,
  weekId as weekIdOf,
  weekRange,
  weekRangeOf,
  type LogicalDate,
  type TimeSettings,
} from "./time";

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export type DayScore = {
  date: LogicalDate;
  /** 0–100, o null si no había hábitos activos (celda vacía). */
  percent: number | null;
  /** Puntos obtenidos; puede ser negativo. */
  points: number;
  /** Puntos esperados. */
  expected: number;
  /** null cuando `percent` es null. */
  level: HeatLevel | null;
  isRest: boolean;
  hasUncoveredFall: boolean;
};

export type HabitWeekBreakdown = {
  habitId: string;
  name: string;
  polarity: Habit["polarity"];
  expected: number;
  points: number;
  /** Porcentaje del hábito en la semana, o null si no esperaba nada. */
  percent: number | null;
  /** `perWeek`: progreso hacia la meta. */
  perWeek: { done: number; target: number } | null;
};

export type WeekScore = {
  weekId: string;
  start: LogicalDate;
  end: LogicalDate;
  percent: number | null;
  points: number;
  expected: number;
  byHabit: HabitWeekBreakdown[];
};

/** Datos que necesita cualquier cálculo de puntaje. */
export type ScoringInput = {
  habits: Habit[];
  logs: HabitLog[] | LogIndex;
  restDays: RestDay[] | Set<LogicalDate>;
  settings: TimeSettings;
};

type ResolvedInput = {
  habits: Habit[];
  index: LogIndex;
  rests: Set<LogicalDate>;
  settings: TimeSettings;
};

function resolve(input: ScoringInput): ResolvedInput {
  return {
    habits: input.habits,
    index: Array.isArray(input.logs) ? indexLogs(input.logs) : input.logs,
    rests: input.restDays instanceof Set ? input.restDays : restDaySet(input.restDays),
    settings: input.settings,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Nivel del heatmap a partir del porcentaje (SPEC §5.1). */
export function heatLevel(percent: number | null): HeatLevel | null {
  if (percent === null) return null;
  if (percent === 0) return 0;
  if (percent < 40) return 1;
  if (percent < 70) return 2;
  if (percent < 90) return 3;
  return 4;
}

/* -------------------------------------------------------------------------- */
/* Puntaje diario                                                              */
/* -------------------------------------------------------------------------- */

/** Aporte de un hábito a un día concreto. */
function dayContribution(
  habit: Habit,
  date: LogicalDate,
  resolved: ResolvedInput,
  perWeekCounts: boolean,
): { expected: number; points: number; uncovered: number } {
  const version = versionAt(habit, date);
  if (!version) return { expected: 0, points: 0, uncovered: 0 };

  const weight = weightOf(version);
  const logs = resolved.index.forHabitOn(habit.id, date);
  const progress = dayProgress(habit, date, logs);

  if (habit.polarity === "quit") {
    // Los días de descanso no eximen de los hábitos malos (SPEC §4.2).
    const points = progress.uncovered > 0 ? -weight * progress.uncovered : weight;
    return { expected: weight, points, uncovered: progress.uncovered };
  }

  const isRest = resolved.rests.has(date);
  const due = isDue(habit, date, { isRestDay: isRest, settings: resolved.settings });

  if (due) {
    return { expected: weight, points: weight * progress.credit, uncovered: 0 };
  }

  if (version.schedule.type === "perWeek" && !isRest && perWeekCounts) {
    return { expected: weight, points: weight * progress.credit, uncovered: 0 };
  }

  // No era debido (descanso, día fuera de `weekdays`, `perWeek` ya cubierto):
  // lo que se haga suma como bonus sin aumentar lo esperado (SPEC §4.2).
  return { expected: 0, points: weight * progress.credit, uncovered: 0 };
}

/** Puntaje de un día lógico (SPEC §5.1). */
export function dayScore(date: LogicalDate, input: ScoringInput): DayScore {
  const resolved = resolve(input);
  const weekDates = eachDay(...rangeTuple(weekRangeOf(date)));

  let expected = 0;
  let points = 0;
  let hasUncoveredFall = false;

  for (const habit of resolved.habits) {
    if (!isActive(habit, date, resolved.settings)) continue;

    const version = versionAt(habit, date);
    const perWeekCounts =
      version?.schedule.type === "perWeek"
        ? perWeekCountingDates(habit, weekDates, resolved.index, resolved.settings).includes(date)
        : false;

    const contribution = dayContribution(habit, date, resolved, perWeekCounts);
    expected += contribution.expected;
    points += contribution.points;
    if (contribution.uncovered > 0) hasUncoveredFall = true;
  }

  // E = 0 (sin hábitos activos, o solo bonus) → celda vacía, no 0 % (SPEC §13.7).
  const percent = expected > 0 ? clamp01(points / expected) * 100 : null;

  return {
    date,
    percent,
    points,
    expected,
    level: heatLevel(percent),
    isRest: resolved.rests.has(date),
    hasUncoveredFall,
  };
}

function rangeTuple(range: { start: LogicalDate; end: LogicalDate }): [LogicalDate, LogicalDate] {
  return [range.start, range.end];
}

/** Puntajes de un rango de días, listo para el heatmap. */
export function dayScores(from: LogicalDate, to: LogicalDate, input: ScoringInput): DayScore[] {
  const resolved = resolve(input);
  return eachDay(from, to).map((date) =>
    dayScore(date, {
      habits: resolved.habits,
      logs: resolved.index,
      restDays: resolved.rests,
      settings: resolved.settings,
    }),
  );
}

/* -------------------------------------------------------------------------- */
/* Puntaje semanal                                                             */
/* -------------------------------------------------------------------------- */

/** Días activos del hábito dentro de la semana. */
function activeDaysOfWeek(
  habit: Habit,
  weekDates: LogicalDate[],
  settings: TimeSettings,
): LogicalDate[] {
  return weekDates.filter((date) => isActive(habit, date, settings));
}

/** Puntaje semanal (SPEC §5.2). */
export function weekScore(id: string, input: ScoringInput): WeekScore {
  const { start, end } = weekRange(id);
  return weekScoreForRange(id, start, end, input);
}

export function weekScoreOf(date: LogicalDate, input: ScoringInput): WeekScore {
  const { start, end } = weekRangeOf(date);
  return weekScoreForRange(weekIdOf(date), start, end, input);
}

function weekScoreForRange(
  id: string,
  start: LogicalDate,
  end: LogicalDate,
  input: ScoringInput,
): WeekScore {
  const resolved = resolve(input);
  const weekDates = eachDay(start, end);
  const byHabit: HabitWeekBreakdown[] = [];

  let totalExpected = 0;
  let totalPoints = 0;

  for (const habit of resolved.habits) {
    const activeDays = activeDaysOfWeek(habit, weekDates, resolved.settings);
    if (activeDays.length === 0) continue;

    const lastDay = activeDays[activeDays.length - 1]!;
    const version = versionAt(habit, lastDay);
    if (!version) continue;

    let expected = 0;
    let points = 0;
    let perWeek: { done: number; target: number } | null = null;

    if (habit.polarity === "quit" || version.schedule.type !== "perWeek") {
      for (const date of activeDays) {
        const contribution = dayContribution(habit, date, resolved, false);
        expected += contribution.expected;
        points += contribution.points;
      }
    } else {
      // perWeek: la meta se mide en la semana, proporcional a los días activos.
      const weight = weightOf(version);
      const target = Math.ceil((version.schedule.times * activeDays.length) / 7);
      let done = 0;
      for (const date of activeDays) {
        const dayVersion = versionAt(habit, date);
        if (!dayVersion) continue;
        const progress = dayProgress(habit, date, resolved.index.forHabitOn(habit.id, date));
        done += progress.credit;
      }
      done = Math.min(done, target);
      expected = weight * target;
      points = weight * done;
      perWeek = { done, target };
    }

    totalExpected += expected;
    totalPoints += points;
    byHabit.push({
      habitId: habit.id,
      name: habit.name,
      polarity: habit.polarity,
      expected,
      points,
      percent: expected > 0 ? clamp01(points / expected) * 100 : null,
      perWeek,
    });
  }

  return {
    weekId: id,
    start,
    end,
    percent: totalExpected > 0 ? clamp01(totalPoints / totalExpected) * 100 : null,
    points: totalPoints,
    expected: totalExpected,
    byHabit,
  };
}

/* -------------------------------------------------------------------------- */
/* Proyección de la semana en curso                                            */
/* -------------------------------------------------------------------------- */

export type ProjectionSuggestion = {
  habitId: string;
  name: string;
  /** Cuántas veces más hace falta cumplirlo. */
  times: number;
  points: number;
};

export type WeekProjection = {
  weekId: string;
  /** Porcentaje con lo esperado hasta hoy (lo que ya se puede juzgar). */
  currentPercent: number | null;
  /** Porcentaje si de aquí al domingo se cumple todo. */
  bestPossiblePercent: number | null;
  targetPercent: number;
  /** Puntos que faltan para el objetivo sobre el esperado de la semana completa. */
  pointsNeeded: number;
  reachable: boolean;
  alreadyThere: boolean;
  suggestions: ProjectionSuggestion[];
};

/**
 * Qué falta para llegar a `targetPercent` en la semana en curso (SPEC §5.2).
 * `today` acota lo ya ocurrido; los días siguientes se consideran alcanzables.
 */
export function projection(
  todayDate: LogicalDate,
  targetPercent: number,
  input: ScoringInput,
): WeekProjection {
  const resolved = resolve(input);
  const { start, end } = weekRangeOf(todayDate);
  const weekDates = eachDay(start, end);
  const id = weekIdOf(todayDate);

  let expectedSoFar = 0;
  let pointsSoFar = 0;
  let expectedFull = 0;
  let bestPossible = 0;
  const suggestions: ProjectionSuggestion[] = [];

  for (const habit of resolved.habits) {
    const activeDays = activeDaysOfWeek(habit, weekDates, resolved.settings);
    if (activeDays.length === 0) continue;
    const lastDay = activeDays[activeDays.length - 1]!;
    const version = versionAt(habit, lastDay);
    if (!version) continue;
    const weight = weightOf(version);

    if (habit.polarity === "quit") {
      for (const date of activeDays) {
        const contribution = dayContribution(habit, date, resolved, false);
        expectedFull += contribution.expected;
        if (date <= todayDate) {
          expectedSoFar += contribution.expected;
          pointsSoFar += contribution.points;
          bestPossible += contribution.points;
        } else {
          // Los días que quedan se asumen limpios.
          bestPossible += weight;
        }
      }
      continue;
    }

    if (version.schedule.type === "perWeek") {
      const target = Math.ceil((version.schedule.times * activeDays.length) / 7);
      let done = 0;
      for (const date of activeDays) {
        if (date > todayDate) continue;
        const progress = dayProgress(habit, date, resolved.index.forHabitOn(habit.id, date));
        done += progress.credit;
      }
      done = Math.min(done, target);
      const remainingDays = activeDays.filter(
        (date) => date > todayDate && !resolved.rests.has(date),
      ).length;
      const stillPossible = Math.min(target, done + remainingDays);

      expectedFull += weight * target;
      expectedSoFar += weight * done; // lo ya hecho es lo único exigible hasta hoy
      pointsSoFar += weight * done;
      bestPossible += weight * stillPossible;

      const missing = Math.ceil(target - done);
      if (missing > 0) {
        suggestions.push({
          habitId: habit.id,
          name: habit.name,
          times: missing,
          points: weight * missing,
        });
      }
      continue;
    }

    for (const date of activeDays) {
      const contribution = dayContribution(habit, date, resolved, false);
      expectedFull += contribution.expected;
      if (date <= todayDate) {
        expectedSoFar += contribution.expected;
        pointsSoFar += contribution.points;
        bestPossible += contribution.points;
        if (contribution.expected > 0 && contribution.points < contribution.expected) {
          // Un día debido ya pasado solo se puede arreglar editando el pasado.
          if (date === todayDate) {
            suggestions.push({
              habitId: habit.id,
              name: habit.name,
              times: 1,
              points: contribution.expected - contribution.points,
            });
          }
        }
      } else {
        bestPossible += contribution.expected;
        if (contribution.expected > 0) {
          const existing = suggestions.find((s) => s.habitId === habit.id);
          if (existing) {
            existing.times += 1;
            existing.points += contribution.expected;
          } else {
            suggestions.push({
              habitId: habit.id,
              name: habit.name,
              times: 1,
              points: contribution.expected,
            });
          }
        }
      }
    }
  }

  const currentPercent = expectedSoFar > 0 ? clamp01(pointsSoFar / expectedSoFar) * 100 : null;
  const bestPossiblePercent = expectedFull > 0 ? clamp01(bestPossible / expectedFull) * 100 : null;
  const needed = (targetPercent / 100) * expectedFull - pointsSoFar;

  return {
    weekId: id,
    currentPercent,
    bestPossiblePercent,
    targetPercent,
    pointsNeeded: Math.max(0, needed),
    reachable: bestPossiblePercent !== null && bestPossiblePercent >= targetPercent,
    alreadyThere: expectedFull > 0 && pointsSoFar >= (targetPercent / 100) * expectedFull,
    suggestions: suggestions.sort((a, b) => b.points - a.points),
  };
}

/** Día de la semana (1–7) con peor cumplimiento histórico de un hábito. */
export function weekdayPerformance(
  habit: Habit,
  from: LogicalDate,
  to: LogicalDate,
  input: ScoringInput,
): Array<{ weekday: number; due: number; done: number; rate: number | null }> {
  const resolved = resolve(input);
  const buckets = Array.from({ length: 7 }, (_, i) => ({
    weekday: i + 1,
    due: 0,
    done: 0,
    rate: null as number | null,
  }));

  for (const date of eachDay(from, to)) {
    if (!isActive(habit, date, resolved.settings)) continue;
    const isRest = resolved.rests.has(date);
    if (!isDue(habit, date, { isRestDay: isRest, settings: resolved.settings })) continue;
    const bucket = buckets[isoWeekday(date) - 1]!;
    bucket.due += 1;
    const progress = dayProgress(habit, date, resolved.index.forHabitOn(habit.id, date));
    if (progress.credit >= 1) bucket.done += 1;
  }

  for (const bucket of buckets) {
    bucket.rate = bucket.due > 0 ? (bucket.done / bucket.due) * 100 : null;
  }
  return buckets;
}

/** Tasa de cumplimiento de un hábito en un rango (días cumplidos / días debidos). */
export function fulfillmentRate(
  habit: Habit,
  from: LogicalDate,
  to: LogicalDate,
  input: ScoringInput,
): { due: number; done: number; rate: number | null } {
  const buckets = weekdayPerformance(habit, from, to, input);
  const due = buckets.reduce((total, b) => total + b.due, 0);
  const done = buckets.reduce((total, b) => total + b.done, 0);
  return { due, done, rate: due > 0 ? (done / due) * 100 : null };
}
