/**
 * Recordatorios — SPEC §9.1 y §9.3.
 *
 * Decide qué notificación toca y cuál se descarta. Puro: lo usa el scheduler del
 * servidor inyectando `now`, y los tests recorren semanas enteras sin esperar.
 */
import { isActive, isDue, versionAt } from "./habits";
import type { Habit, Reminder, Settings, Task } from "./schemas";
import {
  daysLeftInWeek,
  instantAt,
  isoWeekday,
  minutesOfDay,
  timeOfDay,
  type LogicalDate,
  type TimeSettings,
} from "./time";

/** Ventana máxima de retraso con la que todavía se envía algo (SPEC §9.3). */
export const MAX_DELAY_MIN = 10;

export type ReminderDecision = {
  send: boolean;
  /** Motivo legible, para registro y depuración. */
  reason:
    | "ok"
    | "habit-inactive"
    | "not-due"
    | "wrong-weekday"
    | "already-done"
    | "rest-day"
    | "quiet-hours"
    | "not-behind"
    | "too-late"
    | "task-closed";
};

const OK: ReminderDecision = { send: true, reason: "ok" };

function no(reason: ReminderDecision["reason"]): ReminderDecision {
  return { send: false, reason };
}

/**
 * ¿La hora cae dentro de las horas de silencio? El rango puede cruzar la
 * medianoche (23:00–07:00).
 */
export function isWithinQuietHours(
  time: string,
  quietHours: { start: string; end: string },
): boolean {
  const minutes = minutesOfDay(time);
  const start = minutesOfDay(quietHours.start);
  const end = minutesOfDay(quietHours.end);
  if (start === end) return false;
  if (start < end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

/**
 * "En riesgo" para un `perWeek` (SPEC §9.1):
 * faltan > 0 y los días que quedan (contando hoy) ≤ faltan + 1.
 */
export function isPerWeekAtRisk(remaining: number, daysLeft: number): boolean {
  return remaining > 0 && daysLeft <= remaining + 1;
}

export type HabitReminderContext = {
  habit: Habit;
  reminder: Reminder;
  /** Fecha lógica a la que pertenece el envío. */
  date: LogicalDate;
  /** Instante en que el scheduler está evaluando. */
  now: number;
  settings: Settings;
  isRestDay: boolean;
  fulfilledToday: boolean;
  /** Progreso semanal del hábito, solo para `perWeek`. */
  perWeek: { remaining: number } | null;
};

/** ¿Se envía este recordatorio de hábito? (SPEC §9.1) */
export function shouldSendHabitReminder(context: HabitReminderContext): ReminderDecision {
  const { habit, reminder, date, settings } = context;
  const timeSettings: TimeSettings = {
    timezone: settings.timezone,
    dayStartHour: settings.dayStartHour,
  };

  if (!isActive(habit, date, timeSettings)) return no("habit-inactive");
  if (habit.polarity === "quit") return no("not-due"); // los hábitos malos no se recuerdan
  if (!reminder.days.includes(isoWeekday(date))) return no("wrong-weekday");
  if (context.isRestDay) return no("rest-day");
  if (context.fulfilledToday) return no("already-done");

  const version = versionAt(habit, date);
  if (!version) return no("habit-inactive");

  if (version.schedule.type !== "perWeek") {
    if (!isDue(habit, date, { isRestDay: context.isRestDay, settings: timeSettings })) {
      return no("not-due");
    }
  }

  if (reminder.onlyIfBehind && version.schedule.type === "perWeek") {
    const remaining = context.perWeek?.remaining ?? 0;
    if (!isPerWeekAtRisk(remaining, daysLeftInWeek(date))) return no("not-behind");
  }

  if (isWithinQuietHours(reminder.time, settings.notifications.quietHours)) {
    return no("quiet-hours");
  }

  const scheduledAt = instantAt(date, reminder.time, timeSettings);
  if (context.now - scheduledAt > MAX_DELAY_MIN * 60_000) return no("too-late");

  return OK;
}

export type TaskReminderContext = {
  task: Task;
  now: number;
  settings: Settings;
};

/** ¿Se envía el aviso de una tarea con `remindAt`? */
export function shouldSendTaskReminder(context: TaskReminderContext): ReminderDecision {
  const { task, now, settings } = context;
  if (task.deletedAt !== null) return no("task-closed");
  if (task.status === "completed" || task.status === "discarded") return no("task-closed");
  if (task.remindAt === null) return no("not-due");
  if (now < task.remindAt) return no("not-due");
  if (now - task.remindAt > MAX_DELAY_MIN * 60_000) return no("too-late");

  const timeAtReminder = timeOfDay(task.remindAt, settings.timezone);
  if (isWithinQuietHours(timeAtReminder, settings.notifications.quietHours)) {
    return no("quiet-hours");
  }
  return OK;
}

/**
 * Instantes en los que hay que disparar los recordatorios de un día lógico.
 * El scheduler pide esto una vez por tick y filtra por su ventana.
 */
export function habitReminderSchedule(
  habits: Habit[],
  date: LogicalDate,
  settings: Settings,
): Array<{ habit: Habit; reminder: Reminder; fireAt: number }> {
  const timeSettings: TimeSettings = {
    timezone: settings.timezone,
    dayStartHour: settings.dayStartHour,
  };
  const out: Array<{ habit: Habit; reminder: Reminder; fireAt: number }> = [];

  for (const habit of habits) {
    if (!isActive(habit, date, timeSettings)) continue;
    if (habit.polarity === "quit") continue;
    for (const reminder of habit.reminders) {
      if (!reminder.days.includes(isoWeekday(date))) continue;
      out.push({ habit, reminder, fireAt: instantAt(date, reminder.time, timeSettings) });
    }
  }

  return out.sort((a, b) => a.fireAt - b.fireAt);
}

/** Instantes de los resúmenes activos de un día lógico (SPEC §9.2). */
export function summarySchedule(
  date: LogicalDate,
  settings: Settings,
): Array<{ kind: SummaryKind; fireAt: number }> {
  const timeSettings: TimeSettings = {
    timezone: settings.timezone,
    dayStartHour: settings.dayStartHour,
  };
  const weekday = isoWeekday(date);
  const dayOfMonth = Number(date.slice(8, 10));
  const slots = settings.notifications;
  const out: Array<{ kind: SummaryKind; fireAt: number }> = [];

  const push = (kind: SummaryKind, time: string) => {
    out.push({ kind, fireAt: instantAt(date, time, timeSettings) });
  };

  if (slots.dailySummary.enabled) push("daily", slots.dailySummary.time);
  if (slots.morningSummary.enabled) push("morning", slots.morningSummary.time);
  if (slots.weeklyPreview.enabled && weekday === 7) push("weeklyPreview", slots.weeklyPreview.time);
  if (slots.weeklyClose.enabled && weekday === 1) push("weeklyClose", slots.weeklyClose.time);
  if (slots.monthly.enabled && dayOfMonth === 1) push("monthly", slots.monthly.time);

  return out.sort((a, b) => a.fireAt - b.fireAt);
}

export type SummaryKind = "daily" | "morning" | "weeklyPreview" | "weeklyClose" | "monthly";

/**
 * ¿Un envío programado entra en la ventana del tick? Descarta lo que quedó
 * atrás más de 10 minutos (SPEC §9.3) y lo que cae en horas de silencio.
 */
export function isFireable(fireAt: number, now: number, settings: Settings): ReminderDecision {
  if (now < fireAt) return no("not-due");
  if (now - fireAt > MAX_DELAY_MIN * 60_000) return no("too-late");
  if (isWithinQuietHours(timeOfDay(fireAt, settings.timezone), settings.notifications.quietHours)) {
    return no("quiet-hours");
  }
  return OK;
}
