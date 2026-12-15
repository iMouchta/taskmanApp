/**
 * Rachas — SPEC §7 y §6.3.
 *
 * El día de hoy nunca rompe una racha: está pendiente hasta que termine el día
 * lógico. Los días de descanso se saltan (no suman ni rompen).
 */
import {
  creditFor,
  fallUnits,
  habitStartDate,
  indexLogs,
  isActive,
  isDue,
  perWeekProgress,
  restDaySet,
  sumLogValues,
  uncoveredUnits,
  versionAt,
  type LogIndex,
} from "./habits";
import type { Habit, HabitLog, RestDay } from "./schemas";
import type { DayScore } from "./scoring";
import {
  addDays,
  diffDays,
  eachDay,
  weekId as weekIdOf,
  weekRange,
  type LogicalDate,
  type TimeSettings,
} from "./time";

export type Streak = { current: number; best: number };

export type QuitMetrics = {
  /** Días seguidos sin ninguna caída. */
  cleanDays: number;
  bestCleanDays: number;
  /** Días seguidos sin caídas no cubiertas. */
  controlDays: number;
  bestControlDays: number;
  /** Días desde la última caída (null si nunca hubo). */
  daysSinceLastFall: number | null;
  lastFallDate: LogicalDate | null;
};

export type StreakInput = {
  habits: Habit[];
  logs: HabitLog[] | LogIndex;
  restDays: RestDay[] | Set<LogicalDate>;
  settings: TimeSettings;
};

type Resolved = {
  index: LogIndex;
  rests: Set<LogicalDate>;
  settings: TimeSettings;
};

function resolve(input: StreakInput): Resolved {
  return {
    index: Array.isArray(input.logs) ? indexLogs(input.logs) : input.logs,
    rests: input.restDays instanceof Set ? input.restDays : restDaySet(input.restDays),
    settings: input.settings,
  };
}

function fulfilledOn(habit: Habit, date: LogicalDate, resolved: Resolved): boolean {
  const version = versionAt(habit, date);
  if (!version) return false;
  const logs = resolved.index.forHabitOn(habit.id, date);
  if (logs.length === 0) return false;
  return creditFor(version.measure, sumLogValues(version.measure, logs)) >= 1;
}

/**
 * Racha de un hábito bueno.
 * `daily`/`weekdays`: días debidos consecutivos cumplidos.
 * `perWeek`: semanas consecutivas con la meta cumplida.
 */
export function habitStreak(habit: Habit, todayDate: LogicalDate, input: StreakInput): Streak {
  const resolved = resolve(input);
  const version = versionAt(habit, todayDate) ?? versionAt(habit, habitStartDate(habit));
  if (!version) return { current: 0, best: 0 };

  if (habit.polarity === "quit") {
    const metrics = quitMetrics(habit, todayDate, input);
    return { current: metrics.controlDays, best: metrics.bestControlDays };
  }

  if (version.schedule.type === "perWeek") {
    return perWeekStreak(habit, todayDate, resolved);
  }

  return dueDayStreak(habit, todayDate, resolved);
}

function dueDayStreak(habit: Habit, todayDate: LogicalDate, resolved: Resolved): Streak {
  const start = habitStartDate(habit);
  if (todayDate < start) return { current: 0, best: 0 };

  // Racha actual: hacia atrás desde hoy.
  let current = 0;
  for (let date = todayDate; date >= start; date = addDays(date, -1)) {
    if (!isActive(habit, date, resolved.settings)) break;
    const isRest = resolved.rests.has(date);
    if (!isDue(habit, date, { isRestDay: isRest, settings: resolved.settings })) continue;
    if (fulfilledOn(habit, date, resolved)) {
      current += 1;
      continue;
    }
    // Hoy pendiente no rompe la racha.
    if (date === todayDate) continue;
    break;
  }

  // Mejor racha: recorrido completo del historial.
  let best = 0;
  let run = 0;
  for (const date of eachDay(start, todayDate)) {
    if (!isActive(habit, date, resolved.settings)) continue;
    const isRest = resolved.rests.has(date);
    if (!isDue(habit, date, { isRestDay: isRest, settings: resolved.settings })) continue;
    if (fulfilledOn(habit, date, resolved)) {
      run += 1;
      if (run > best) best = run;
    } else if (date !== todayDate) {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current) };
}

function perWeekStreak(habit: Habit, todayDate: LogicalDate, resolved: Resolved): Streak {
  const start = habitStartDate(habit);
  if (todayDate < start) return { current: 0, best: 0 };

  const weeks: string[] = [];
  for (let date = weekRange(weekIdOf(start)).start; date <= todayDate; date = addDays(date, 7)) {
    weeks.push(weekIdOf(date));
  }

  const currentWeek = weekIdOf(todayDate);
  const met = weeks.map((id) => {
    const { start: weekStart, end } = weekRange(id);
    const dates = eachDay(weekStart, end).filter((date) =>
      isActive(habit, date, resolved.settings),
    );
    if (dates.length === 0) return null;
    const progress = perWeekProgress(habit, dates, resolved.index, resolved.settings);
    return progress.target > 0 ? progress.done >= progress.target : null;
  });

  let current = 0;
  for (let i = met.length - 1; i >= 0; i -= 1) {
    const value = met[i];
    if (value === null) continue;
    if (value) {
      current += 1;
      continue;
    }
    if (weeks[i] === currentWeek) continue; // la semana en curso no rompe
    break;
  }

  let best = 0;
  let run = 0;
  met.forEach((value, i) => {
    if (value === null) return;
    if (value) {
      run += 1;
      if (run > best) best = run;
    } else if (weeks[i] !== currentWeek) {
      run = 0;
    }
  });

  return { current, best: Math.max(best, current) };
}

/** Métricas de un hábito malo (SPEC §6.3). */
export function quitMetrics(habit: Habit, todayDate: LogicalDate, input: StreakInput): QuitMetrics {
  const resolved = resolve(input);
  const start = habitStartDate(habit);

  let cleanDays = 0;
  let controlDays = 0;
  let countingClean = true;
  let countingControl = true;
  let lastFallDate: LogicalDate | null = null;

  for (let date = todayDate; date >= start; date = addDays(date, -1)) {
    if (!isActive(habit, date, resolved.settings)) break;
    const logs = resolved.index.forHabitOn(habit.id, date);
    const units = fallUnits(logs);
    const uncovered = uncoveredUnits(logs);

    if (units > 0 && lastFallDate === null) lastFallDate = date;
    if (countingClean) {
      if (units === 0) cleanDays += 1;
      else countingClean = false;
    }
    if (countingControl) {
      if (uncovered === 0) controlDays += 1;
      else countingControl = false;
    }
    if (!countingClean && !countingControl) break;
  }

  let bestClean = 0;
  let bestControl = 0;
  let runClean = 0;
  let runControl = 0;
  for (const date of eachDay(start, todayDate)) {
    if (!isActive(habit, date, resolved.settings)) continue;
    const logs = resolved.index.forHabitOn(habit.id, date);
    if (fallUnits(logs) === 0) {
      runClean += 1;
      if (runClean > bestClean) bestClean = runClean;
    } else {
      runClean = 0;
    }
    if (uncoveredUnits(logs) === 0) {
      runControl += 1;
      if (runControl > bestControl) bestControl = runControl;
    } else {
      runControl = 0;
    }
  }

  return {
    cleanDays,
    bestCleanDays: Math.max(bestClean, cleanDays),
    controlDays,
    bestControlDays: Math.max(bestControl, controlDays),
    daysSinceLastFall: lastFallDate ? diffDays(lastFallDate, todayDate) : null,
    lastFallDate,
  };
}

/**
 * Racha global (SPEC §7): días lógicos consecutivos con `percent ≥ umbral`.
 * Los descansos se saltan; hoy no rompe hasta que termine.
 */
export function globalStreak(
  scores: DayScore[],
  threshold: number,
  todayDate: LogicalDate,
): Streak {
  const ordered = [...scores].sort((a, b) => (a.date < b.date ? -1 : 1));

  let current = 0;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const score = ordered[i]!;
    if (score.date > todayDate) continue;
    if (score.percent === null || score.isRest) continue; // día neutro: se salta
    if (score.percent >= threshold) {
      current += 1;
      continue;
    }
    if (score.date === todayDate) continue;
    break;
  }

  let best = 0;
  let run = 0;
  for (const score of ordered) {
    if (score.date > todayDate) continue;
    if (score.percent === null || score.isRest) continue;
    if (score.percent >= threshold) {
      run += 1;
      if (run > best) best = run;
    } else if (score.date !== todayDate) {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current) };
}
