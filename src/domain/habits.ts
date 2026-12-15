/**
 * Hábitos — SPEC §3 y §4.
 *
 * Versión vigente por fecha, actividad, "debido en el día" y crédito.
 * Todo puro: el "ahora" y la zona entran como parámetros.
 */
import type { Habit, HabitLog, HabitVersion, Measure, RestDay } from "./schemas";
import { isoWeekday, logicalDate, type LogicalDate, type TimeSettings } from "./time";

/** Peso de un hábito según su dificultad: 10 / 20 / 30 (SPEC §5). */
export function weightOf(version: HabitVersion): number {
  return version.difficulty * 10;
}

/** Fecha lógica en que empieza a existir el hábito. */
export function habitStartDate(habit: Habit): LogicalDate {
  return orderedVersions(habit)[0]!.effectiveFrom;
}

/** Versiones ordenadas por `effectiveFrom` ascendente. */
export function orderedVersions(habit: Habit): HabitVersion[] {
  return [...habit.versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
}

/** Versión vigente en una fecha lógica, o `null` si el hábito aún no existía. */
export function versionAt(habit: Habit, date: LogicalDate): HabitVersion | null {
  let current: HabitVersion | null = null;
  for (const version of orderedVersions(habit)) {
    if (version.effectiveFrom <= date) current = version;
    else break;
  }
  return current;
}

/** Fecha lógica en la que se archivó el hábito (deja de contar desde ese día). */
export function habitArchivedDate(habit: Habit, settings: TimeSettings): LogicalDate | null {
  if (habit.archivedAt === null) return null;
  return logicalDate(habit.archivedAt, settings.timezone, settings.dayStartHour);
}

/**
 * ¿El hábito cuenta en esa fecha? (SPEC §3.2)
 * Existía, no está eliminado y no estaba archivado todavía.
 */
export function isActive(habit: Habit, date: LogicalDate, settings: TimeSettings): boolean {
  if (habit.deletedAt !== null) return false;
  if (date < habitStartDate(habit)) return false;
  const archived = habitArchivedDate(habit, settings);
  if (archived !== null && date >= archived) return false;
  return true;
}

/** Hábitos activos en una fecha. */
export function activeHabits(habits: Habit[], date: LogicalDate, settings: TimeSettings): Habit[] {
  return habits.filter((habit) => isActive(habit, date, settings));
}

/**
 * ¿El hábito bueno es "debido" ese día? (SPEC §3.2)
 *
 * - `daily`: siempre · `weekdays`: si el día está en la lista
 * - `perWeek`: nunca es debido un día concreto (lo mide la semana)
 * - En un día de descanso ningún hábito `build` es debido
 */
export function isDue(
  habit: Habit,
  date: LogicalDate,
  options: { isRestDay: boolean; settings: TimeSettings },
): boolean {
  if (habit.polarity === "quit") return false;
  if (options.isRestDay) return false;
  if (!isActive(habit, date, options.settings)) return false;
  const version = versionAt(habit, date);
  if (!version) return false;
  switch (version.schedule.type) {
    case "daily":
      return true;
    case "weekdays":
      return version.schedule.days.includes(isoWeekday(date));
    case "perWeek":
      return false;
  }
}

/** Crédito de un hábito bueno en un día: 0..1 (SPEC §3.2). */
export function creditFor(measure: Measure, totalValue: number): number {
  if (totalValue <= 0) return 0;
  switch (measure.kind) {
    case "check":
      return 1;
    case "duration":
      return Math.min(1, totalValue / measure.targetMin);
    case "count":
      return measure.target <= 0 ? 1 : Math.min(1, totalValue / measure.target);
  }
}

export function isFulfilled(measure: Measure, totalValue: number): boolean {
  return creditFor(measure, totalValue) >= 1;
}

/* -------------------------------------------------------------------------- */
/* Registros                                                                   */
/* -------------------------------------------------------------------------- */

export function liveLogs(logs: HabitLog[]): HabitLog[] {
  return logs.filter((log) => log.deletedAt === null);
}

/**
 * Suma de los valores de varios registros del mismo día.
 * En `check` el día cuenta una sola vez (SPEC §3.2).
 */
export function sumLogValues(measure: Measure, logs: HabitLog[]): number {
  if (logs.length === 0) return 0;
  if (measure.kind === "check") return logs.some((log) => log.value > 0) ? 1 : 0;
  return logs.reduce((total, log) => total + log.value, 0);
}

/** Unidades de caída no cubiertas por la reserva (solo hábitos `quit`). */
export function uncoveredUnits(logs: HabitLog[]): number {
  return logs.reduce((total, log) => total + Math.max(0, log.value - log.coveredUnits), 0);
}

/** Unidades de caída cubiertas por la reserva. */
export function coveredUnits(logs: HabitLog[]): number {
  return logs.reduce((total, log) => total + Math.min(log.value, log.coveredUnits), 0);
}

/** Unidades totales de caída (cubiertas y no cubiertas). */
export function fallUnits(logs: HabitLog[]): number {
  return logs.reduce((total, log) => total + log.value, 0);
}

export type LogIndex = {
  /** Registros vivos por `habitId` y fecha lógica. */
  byHabitAndDate: Map<string, Map<LogicalDate, HabitLog[]>>;
  forHabitOn(habitId: string, date: LogicalDate): HabitLog[];
  datesWithLogs(habitId: string): LogicalDate[];
};

/** Índice de registros para no recorrer la lista una y otra vez. */
export function indexLogs(logs: HabitLog[]): LogIndex {
  const byHabitAndDate = new Map<string, Map<LogicalDate, HabitLog[]>>();
  for (const log of liveLogs(logs)) {
    let byDate = byHabitAndDate.get(log.habitId);
    if (!byDate) {
      byDate = new Map();
      byHabitAndDate.set(log.habitId, byDate);
    }
    const existing = byDate.get(log.date);
    if (existing) existing.push(log);
    else byDate.set(log.date, [log]);
  }
  return {
    byHabitAndDate,
    forHabitOn(habitId, date) {
      return byHabitAndDate.get(habitId)?.get(date) ?? [];
    },
    datesWithLogs(habitId) {
      const dates = [...(byHabitAndDate.get(habitId)?.keys() ?? [])];
      return dates.sort();
    },
  };
}

/** Conjunto de fechas marcadas como día de descanso. */
export function restDaySet(restDays: RestDay[]): Set<LogicalDate> {
  return new Set(restDays.filter((day) => day.deletedAt === null).map((day) => day.date));
}

/**
 * Valor registrado y crédito de un hábito en un día.
 * Para `quit` devuelve las unidades de caída en `value`.
 */
export function dayProgress(
  habit: Habit,
  date: LogicalDate,
  logs: HabitLog[],
): { value: number; credit: number; uncovered: number; covered: number } {
  const version = versionAt(habit, date);
  if (!version) return { value: 0, credit: 0, uncovered: 0, covered: 0 };
  if (habit.polarity === "quit") {
    return {
      value: fallUnits(logs),
      credit: 0,
      uncovered: uncoveredUnits(logs),
      covered: coveredUnits(logs),
    };
  }
  const value = sumLogValues(version.measure, logs);
  return { value, credit: creditFor(version.measure, value), uncovered: 0, covered: 0 };
}

/**
 * Días de una semana en los que un hábito `perWeek` cuenta (SPEC §5.1): los
 * primeros N días con registro, en orden cronológico.
 */
export function perWeekCountingDates(
  habit: Habit,
  weekDates: LogicalDate[],
  index: LogIndex,
  settings: TimeSettings,
): LogicalDate[] {
  const counting: LogicalDate[] = [];
  for (const date of weekDates) {
    if (!isActive(habit, date, settings)) continue;
    const version = versionAt(habit, date);
    if (!version || version.schedule.type !== "perWeek") continue;
    const logs = index.forHabitOn(habit.id, date);
    if (logs.length === 0) continue;
    counting.push(date);
    if (counting.length >= version.schedule.times) break;
  }
  return counting;
}

/** Cuántas veces se cumplió un `perWeek` en la semana (crédito acumulado, tope N). */
export function perWeekProgress(
  habit: Habit,
  weekDates: LogicalDate[],
  index: LogIndex,
  settings: TimeSettings,
): { done: number; target: number; remaining: number } {
  const lastActive = [...weekDates].reverse().find((d) => isActive(habit, d, settings));
  const version = lastActive ? versionAt(habit, lastActive) : null;
  const target = version && version.schedule.type === "perWeek" ? version.schedule.times : 0;

  let done = 0;
  for (const date of weekDates) {
    if (!isActive(habit, date, settings)) continue;
    const dayVersion = versionAt(habit, date);
    if (!dayVersion) continue;
    const logs = index.forHabitOn(habit.id, date);
    if (logs.length === 0) continue;
    done += creditFor(dayVersion.measure, sumLogValues(dayVersion.measure, logs));
    if (done >= target) {
      done = target;
      break;
    }
  }
  return { done, target, remaining: Math.max(0, target - done) };
}

/** Bloque del día al que pertenece una hora, según los límites de Ajustes. */
export function blockAt(
  time: string,
  bounds: { afternoon: string; night: string },
): "morning" | "afternoon" | "night" {
  if (time < bounds.afternoon) return "morning";
  if (time < bounds.night) return "afternoon";
  return "night";
}
