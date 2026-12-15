import { describe, expect, it } from "vitest";

import type { Habit, HabitLog, RestDay } from "../schemas";
import { dayScores } from "../scoring";
import { globalStreak, habitStreak, quitMetrics, type StreakInput } from "../streaks";
import { buildHabit, d, log, quitHabit, restDay, TIME } from "./fixtures";

function input(habits: Habit[], logs: HabitLog[], restDays: RestDay[] = []): StreakInput {
  return { habits, logs, restDays, settings: TIME };
}

describe("racha de hábitos diarios (SPEC §7)", () => {
  const pasear = buildHabit(
    "Pasear",
    { schedule: { type: "daily" }, effectiveFrom: "2026-11-25" },
    { id: "h-pasear" },
  );

  it("cuenta días debidos consecutivos cumplidos", () => {
    const logs = ["2026-12-02", "2026-12-03", "2026-12-04"].map((date) => log("h-pasear", date));
    const streak = habitStreak(pasear, d("2026-12-04"), input([pasear], logs));
    expect(streak.current).toBe(3);
    expect(streak.best).toBe(3);
  });

  it("hoy pendiente no rompe la racha", () => {
    const logs = ["2026-12-02", "2026-12-03"].map((date) => log("h-pasear", date));
    const streak = habitStreak(pasear, d("2026-12-04"), input([pasear], logs));
    expect(streak.current).toBe(2);
  });

  it("un día perdido ayer sí la rompe", () => {
    const logs = ["2026-12-01", "2026-12-02"].map((date) => log("h-pasear", date));
    const streak = habitStreak(pasear, d("2026-12-04"), input([pasear], logs));
    expect(streak.current).toBe(0);
    expect(streak.best).toBe(2);
  });

  it("los días de descanso intermedios se saltan sin romper", () => {
    const logs = ["2026-12-01", "2026-12-02", "2026-12-04"].map((date) => log("h-pasear", date));
    const rest = [restDay("2026-12-03")];
    const streak = habitStreak(pasear, d("2026-12-04"), input([pasear], logs, rest));
    expect(streak.current).toBe(3);
  });

  it("weekdays salta los días que no toca", () => {
    const gym = buildHabit(
      "Ejercitarme",
      { schedule: { type: "weekdays", days: [1, 3, 5] }, effectiveFrom: "2026-11-25" },
      { id: "h-gym" },
    );
    // lunes 30, miércoles 2, viernes 4
    const logs = ["2026-11-30", "2026-12-02", "2026-12-04"].map((date) => log("h-gym", date));
    const streak = habitStreak(gym, d("2026-12-05"), input([gym], logs));
    expect(streak.current).toBe(3);
  });

  it("la duración parcial no cumple el día", () => {
    const leer = buildHabit(
      "Leer",
      {
        schedule: { type: "daily" },
        measure: { kind: "duration", targetMin: 10 },
        effectiveFrom: "2026-11-25",
      },
      { id: "h-leer" },
    );
    const logs = [log("h-leer", "2026-12-02", 10), log("h-leer", "2026-12-03", 4)];
    const streak = habitStreak(leer, d("2026-12-03"), input([leer], logs));
    expect(streak.current).toBe(1); // el 3 está pendiente (hoy), el 2 cumplido
  });
});

describe("racha de hábitos perWeek (SPEC §7)", () => {
  const gym = buildHabit(
    "Ejercitarme",
    { schedule: { type: "perWeek", times: 3 }, difficulty: 3, effectiveFrom: "2026-11-16" },
    { id: "h-gym" },
  );

  it("cuenta semanas consecutivas con la meta cumplida", () => {
    const logs = [
      // W47: 2026-11-16 … 11-22
      log("h-gym", "2026-11-16"),
      log("h-gym", "2026-11-18"),
      log("h-gym", "2026-11-20"),
      // W48: 2026-11-23 … 11-29
      log("h-gym", "2026-11-23"),
      log("h-gym", "2026-11-25"),
      log("h-gym", "2026-11-27"),
      // W49 en curso: solo 1
      log("h-gym", "2026-11-30"),
    ];
    const streak = habitStreak(gym, d("2026-12-02"), input([gym], logs));
    expect(streak.current).toBe(2); // la semana en curso no rompe
    expect(streak.best).toBe(2);
  });

  it("una semana fallada rompe la racha", () => {
    const logs = [
      log("h-gym", "2026-11-16"),
      log("h-gym", "2026-11-18"),
      log("h-gym", "2026-11-20"),
      // W48 incompleta
      log("h-gym", "2026-11-23"),
    ];
    const streak = habitStreak(gym, d("2026-12-02"), input([gym], logs));
    expect(streak.current).toBe(0);
    expect(streak.best).toBe(1);
  });
});

describe("métricas de hábitos malos (SPEC §6.3)", () => {
  const fumar = quitHabit("Fumar", { effectiveFrom: "2026-11-01" }, { id: "h-fumar" });

  it("días limpios y racha de control", () => {
    const logs = [
      log("h-fumar", "2026-12-01", 2), // caída no cubierta
      log("h-fumar", "2026-12-03", 1, { coveredUnits: 1 }), // cubierta
    ];
    const metrics = quitMetrics(fumar, d("2026-12-05"), input([fumar], logs));
    // Limpios: 4 y 5 de diciembre.
    expect(metrics.cleanDays).toBe(2);
    // Control: desde el 2 (el 3 fue cubierta, no cuenta como fallo).
    expect(metrics.controlDays).toBe(4);
    expect(metrics.daysSinceLastFall).toBe(2);
    expect(metrics.lastFallDate).toBe("2026-12-03");
  });

  it("sin caídas, todo el historial está limpio", () => {
    const metrics = quitMetrics(fumar, d("2026-11-10"), input([fumar], []));
    expect(metrics.cleanDays).toBe(10);
    expect(metrics.controlDays).toBe(10);
    expect(metrics.daysSinceLastFall).toBeNull();
  });

  it("una caída hoy corta los días limpios", () => {
    const logs = [log("h-fumar", "2026-12-05", 1)];
    const metrics = quitMetrics(fumar, d("2026-12-05"), input([fumar], logs));
    expect(metrics.cleanDays).toBe(0);
    expect(metrics.controlDays).toBe(0);
    expect(metrics.daysSinceLastFall).toBe(0);
  });

  it("habitStreak de un quit usa la racha de control", () => {
    const logs = [log("h-fumar", "2026-12-01", 1, { coveredUnits: 1 })];
    const streak = habitStreak(fumar, d("2026-12-05"), input([fumar], logs));
    const metrics = quitMetrics(fumar, d("2026-12-05"), input([fumar], logs));
    expect(streak.current).toBe(metrics.controlDays);
  });
});

describe("racha global (SPEC §7)", () => {
  const pasear = buildHabit(
    "Pasear",
    { schedule: { type: "daily" }, effectiveFrom: "2026-11-25" },
    { id: "h-pasear" },
  );

  function scoresFor(dates: string[], rest: RestDay[] = []) {
    const logs = dates.map((date) => log("h-pasear", date));
    return dayScores(d("2026-11-30"), d("2026-12-05"), {
      habits: [pasear],
      logs,
      restDays: rest,
      settings: TIME,
    });
  }

  it("cuenta días consecutivos por encima del umbral", () => {
    const scores = scoresFor(["2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(globalStreak(scores, 70, d("2026-12-05")).current).toBe(3);
  });

  it("hoy por debajo del umbral no rompe", () => {
    const scores = scoresFor(["2026-12-03", "2026-12-04"]);
    expect(globalStreak(scores, 70, d("2026-12-05")).current).toBe(2);
  });

  it("los días de descanso se saltan", () => {
    const scores = scoresFor(["2026-12-03", "2026-12-05"], [restDay("2026-12-04")]);
    expect(globalStreak(scores, 70, d("2026-12-05")).current).toBe(2);
  });

  it("guarda la mejor racha del historial", () => {
    const scores = scoresFor(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-05"]);
    const streak = globalStreak(scores, 70, d("2026-12-05"));
    expect(streak.best).toBe(3);
    expect(streak.current).toBe(1);
  });
});
