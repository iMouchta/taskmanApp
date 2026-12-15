import { describe, expect, it } from "vitest";

import {
  habitReminderSchedule,
  isFireable,
  isPerWeekAtRisk,
  isWithinQuietHours,
  shouldSendHabitReminder,
  shouldSendTaskReminder,
  summarySchedule,
  type HabitReminderContext,
} from "../reminders";
import type { Reminder } from "../schemas";
import { instantAt } from "../time";
import { buildHabit, d, quitHabit, settings, task, TIME, T0 } from "./fixtures";

const SETTINGS = settings();

const REMINDER: Reminder = {
  id: "rem-1",
  time: "18:00",
  days: [1, 2, 3, 4, 5, 6, 7],
  onlyIfBehind: false,
};

const GYM = buildHabit(
  "Ejercitarme",
  { schedule: { type: "perWeek", times: 3 }, difficulty: 3, effectiveFrom: "2026-11-01" },
  { id: "h-gym", reminders: [REMINDER] },
);

const PASEAR = buildHabit(
  "Pasear",
  { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
  { id: "h-pasear", reminders: [REMINDER] },
);

function context(overrides: Partial<HabitReminderContext> = {}): HabitReminderContext {
  const date = overrides.date ?? d("2026-12-02");
  const reminder = overrides.reminder ?? REMINDER;
  return {
    habit: overrides.habit ?? PASEAR,
    reminder,
    date,
    now: overrides.now ?? instantAt(date, reminder.time, TIME),
    settings: overrides.settings ?? SETTINGS,
    isRestDay: overrides.isRestDay ?? false,
    fulfilledToday: overrides.fulfilledToday ?? false,
    perWeek: overrides.perWeek ?? null,
  };
}

describe("horas de silencio (SPEC §9.3)", () => {
  const quiet = { start: "23:00", end: "07:00" };

  it("cubre el rango que cruza la medianoche", () => {
    expect(isWithinQuietHours("23:30", quiet)).toBe(true);
    expect(isWithinQuietHours("03:00", quiet)).toBe(true);
    expect(isWithinQuietHours("06:59", quiet)).toBe(true);
    expect(isWithinQuietHours("07:00", quiet)).toBe(false);
    expect(isWithinQuietHours("22:59", quiet)).toBe(false);
  });

  it("también funciona dentro del mismo día", () => {
    expect(isWithinQuietHours("14:00", { start: "13:00", end: "15:00" })).toBe(true);
    expect(isWithinQuietHours("16:00", { start: "13:00", end: "15:00" })).toBe(false);
  });

  it("un rango vacío no silencia nada", () => {
    expect(isWithinQuietHours("03:00", { start: "07:00", end: "07:00" })).toBe(false);
  });
});

describe("en riesgo para perWeek (SPEC §9.1)", () => {
  it("faltan > 0 y días restantes ≤ faltan + 1", () => {
    expect(isPerWeekAtRisk(0, 7)).toBe(false);
    expect(isPerWeekAtRisk(1, 7)).toBe(false);
    expect(isPerWeekAtRisk(1, 2)).toBe(true);
    expect(isPerWeekAtRisk(2, 3)).toBe(true);
    expect(isPerWeekAtRisk(2, 4)).toBe(false);
    expect(isPerWeekAtRisk(3, 3)).toBe(true);
  });
});

describe("shouldSendHabitReminder (SPEC §9.1)", () => {
  it("envía cuando todo está en orden", () => {
    expect(shouldSendHabitReminder(context())).toEqual({ send: true, reason: "ok" });
  });

  it("no envía si ya está cumplido", () => {
    expect(shouldSendHabitReminder(context({ fulfilledToday: true }))).toEqual({
      send: false,
      reason: "already-done",
    });
  });

  it("no envía en día de descanso", () => {
    expect(shouldSendHabitReminder(context({ isRestDay: true }))).toEqual({
      send: false,
      reason: "rest-day",
    });
  });

  it("no envía dentro de las horas de silencio", () => {
    const reminder: Reminder = { ...REMINDER, time: "23:30" };
    expect(shouldSendHabitReminder(context({ reminder }))).toEqual({
      send: false,
      reason: "quiet-hours",
    });
  });

  it("respeta los días del recordatorio", () => {
    const reminder: Reminder = { ...REMINDER, days: [6, 7] };
    // 2026-12-02 es miércoles.
    expect(shouldSendHabitReminder(context({ reminder }))).toEqual({
      send: false,
      reason: "wrong-weekday",
    });
  });

  it("no envía si el hábito no es debido ese día", () => {
    const gym = buildHabit(
      "Gym",
      { schedule: { type: "weekdays", days: [1, 5] }, effectiveFrom: "2026-11-01" },
      { id: "h-wd", reminders: [REMINDER] },
    );
    expect(shouldSendHabitReminder(context({ habit: gym }))).toEqual({
      send: false,
      reason: "not-due",
    });
  });

  it("no envía si el hábito todavía no existía o ya está archivado", () => {
    const futuro = buildHabit(
      "Nuevo",
      { schedule: { type: "daily" }, effectiveFrom: "2026-12-10" },
      { id: "h-fut", reminders: [REMINDER] },
    );
    expect(shouldSendHabitReminder(context({ habit: futuro }))).toEqual({
      send: false,
      reason: "habit-inactive",
    });
  });

  it("los hábitos malos no se recuerdan", () => {
    const fumar = quitHabit("Fumar", { effectiveFrom: "2026-11-01" }, { reminders: [REMINDER] });
    expect(shouldSendHabitReminder(context({ habit: fumar })).send).toBe(false);
  });

  it("onlyIfBehind: calla cuando la meta semanal no está en riesgo", () => {
    const reminder: Reminder = { ...REMINDER, onlyIfBehind: true };
    // Miércoles (quedan 5 días), faltan 2 → no está en riesgo.
    expect(
      shouldSendHabitReminder(context({ habit: GYM, reminder, perWeek: { remaining: 2 } })),
    ).toEqual({ send: false, reason: "not-behind" });
  });

  it("onlyIfBehind: avisa cuando sí está en riesgo", () => {
    const reminder: Reminder = { ...REMINDER, onlyIfBehind: true };
    // Sábado (quedan 2 días), falta 1 → en riesgo.
    expect(
      shouldSendHabitReminder(
        context({ habit: GYM, reminder, date: d("2026-12-05"), perWeek: { remaining: 1 } }),
      ),
    ).toEqual({ send: true, reason: "ok" });
  });

  it("descarta lo que lleva más de 10 minutos de retraso (SPEC §9.3)", () => {
    const date = d("2026-12-02");
    const scheduled = instantAt(date, REMINDER.time, TIME);
    expect(shouldSendHabitReminder(context({ now: scheduled + 9 * 60_000 })).send).toBe(true);
    expect(shouldSendHabitReminder(context({ now: scheduled + 11 * 60_000 }))).toEqual({
      send: false,
      reason: "too-late",
    });
  });
});

describe("avisos de tareas", () => {
  it("envía en su momento", () => {
    const remindAt = instantAt(d("2026-12-02"), "09:00", TIME);
    const t = task({ title: "Entrevista", remindAt });
    expect(shouldSendTaskReminder({ task: t, now: remindAt, settings: SETTINGS })).toEqual({
      send: true,
      reason: "ok",
    });
  });

  it("no envía antes de tiempo ni demasiado tarde", () => {
    const remindAt = instantAt(d("2026-12-02"), "09:00", TIME);
    const t = task({ title: "Entrevista", remindAt });
    expect(shouldSendTaskReminder({ task: t, now: remindAt - 1000, settings: SETTINGS }).send).toBe(
      false,
    );
    expect(
      shouldSendTaskReminder({ task: t, now: remindAt + 11 * 60_000, settings: SETTINGS }),
    ).toEqual({ send: false, reason: "too-late" });
  });

  it("no envía para tareas cerradas o sin aviso", () => {
    const remindAt = instantAt(d("2026-12-02"), "09:00", TIME);
    const hecha = task({ title: "X", remindAt, status: "completed" });
    expect(shouldSendTaskReminder({ task: hecha, now: remindAt, settings: SETTINGS })).toEqual({
      send: false,
      reason: "task-closed",
    });
    const sinAviso = task({ title: "Y" });
    expect(shouldSendTaskReminder({ task: sinAviso, now: T0, settings: SETTINGS })).toEqual({
      send: false,
      reason: "not-due",
    });
  });

  it("calla en horas de silencio", () => {
    const remindAt = instantAt(d("2026-12-02"), "23:30", TIME);
    const t = task({ title: "Tarde", remindAt });
    expect(shouldSendTaskReminder({ task: t, now: remindAt, settings: SETTINGS })).toEqual({
      send: false,
      reason: "quiet-hours",
    });
  });
});

describe("agenda de envíos", () => {
  it("habitReminderSchedule ordena por instante", () => {
    const tarde: Reminder = {
      id: "r2",
      time: "21:00",
      days: [1, 2, 3, 4, 5, 6, 7],
      onlyIfBehind: false,
    };
    const habits = [
      { ...PASEAR, reminders: [tarde] },
      { ...GYM, reminders: [REMINDER] },
    ];
    const schedule = habitReminderSchedule(habits, d("2026-12-02"), SETTINGS);
    expect(schedule.map((item) => item.reminder.time)).toEqual(["18:00", "21:00"]);
  });

  it("summarySchedule respeta el día de la semana y el día del mes", () => {
    // Miércoles 2026-12-02: solo el resumen diario (el matinal está apagado).
    expect(summarySchedule(d("2026-12-02"), SETTINGS).map((s) => s.kind)).toEqual(["daily"]);
    // Domingo 2026-12-06: diario + previa semanal.
    expect(summarySchedule(d("2026-12-06"), SETTINGS).map((s) => s.kind)).toEqual([
      "weeklyPreview",
      "daily",
    ]);
    // Lunes 2026-12-07: cierre semanal + diario.
    expect(summarySchedule(d("2026-12-07"), SETTINGS).map((s) => s.kind)).toEqual([
      "weeklyClose",
      "daily",
    ]);
    // Día 1: también el mensual.
    expect(summarySchedule(d("2026-12-01"), SETTINGS).map((s) => s.kind)).toEqual([
      "monthly",
      "daily",
    ]);
  });

  it("isFireable aplica ventana y silencio", () => {
    const fireAt = instantAt(d("2026-12-02"), "21:30", TIME);
    expect(isFireable(fireAt, fireAt, SETTINGS).send).toBe(true);
    expect(isFireable(fireAt, fireAt - 1, SETTINGS)).toEqual({ send: false, reason: "not-due" });
    expect(isFireable(fireAt, fireAt + 11 * 60_000, SETTINGS)).toEqual({
      send: false,
      reason: "too-late",
    });
    const nocturno = instantAt(d("2026-12-02"), "23:30", TIME);
    expect(isFireable(nocturno, nocturno, SETTINGS)).toEqual({
      send: false,
      reason: "quiet-hours",
    });
  });
});
