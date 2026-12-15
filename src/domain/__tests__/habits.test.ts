import { describe, expect, it } from "vitest";

import {
  blockAt,
  coveredUnits,
  creditFor,
  dayProgress,
  fallUnits,
  habitArchivedDate,
  habitStartDate,
  indexLogs,
  isActive,
  isDue,
  isFulfilled,
  liveLogs,
  orderedVersions,
  perWeekCountingDates,
  perWeekProgress,
  restDaySet,
  sumLogValues,
  uncoveredUnits,
  versionAt,
  weightOf,
} from "../habits";
import { eachDay } from "../time";
import { buildHabit, d, log, quitHabit, restDay, TIME } from "./fixtures";

describe("versiones (SPEC §3.2)", () => {
  const habit = buildHabit("Ejercitarme", {
    schedule: { type: "perWeek", times: 3 },
    difficulty: 3,
  });
  habit.versions = [
    {
      effectiveFrom: d("2026-12-07"),
      schedule: { type: "perWeek", times: 2 },
      measure: { kind: "check" },
      difficulty: 3,
    },
    {
      effectiveFrom: d("2026-11-01"),
      schedule: { type: "perWeek", times: 3 },
      measure: { kind: "check" },
      difficulty: 2,
    },
  ];

  it("se ordenan por effectiveFrom", () => {
    expect(orderedVersions(habit).map((v) => v.effectiveFrom)).toEqual([
      "2026-11-01",
      "2026-12-07",
    ]);
    expect(habitStartDate(habit)).toBe("2026-11-01");
  });

  it("versionAt devuelve la vigente de cada fecha", () => {
    expect(versionAt(habit, d("2026-10-31"))).toBeNull();
    expect(versionAt(habit, d("2026-11-01"))?.difficulty).toBe(2);
    expect(versionAt(habit, d("2026-12-06"))?.difficulty).toBe(2);
    expect(versionAt(habit, d("2026-12-07"))?.difficulty).toBe(3);
  });

  it("el peso sale de la dificultad", () => {
    expect(weightOf(versionAt(habit, d("2026-11-01"))!)).toBe(20);
    expect(weightOf(versionAt(habit, d("2026-12-07"))!)).toBe(30);
  });
});

describe("actividad", () => {
  it("un hábito no cuenta antes de su fecha de inicio", () => {
    const habit = buildHabit("Leer", { schedule: { type: "daily" }, effectiveFrom: "2026-12-01" });
    expect(isActive(habit, d("2026-11-30"), TIME)).toBe(false);
    expect(isActive(habit, d("2026-12-01"), TIME)).toBe(true);
  });

  it("archivar lo detiene desde su día lógico", () => {
    // 2026-12-05 18:00 UTC = 14:00 en La Paz → día lógico 2026-12-05.
    const archivedAt = Date.UTC(2026, 11, 5, 18, 0, 0);
    const habit = buildHabit("Leer", { schedule: { type: "daily" } }, { archivedAt });
    expect(habitArchivedDate(habit, TIME)).toBe("2026-12-05");
    expect(isActive(habit, d("2026-12-04"), TIME)).toBe(true);
    expect(isActive(habit, d("2026-12-05"), TIME)).toBe(false);
  });

  it("archivar de madrugada cuenta para el día anterior", () => {
    // 2026-12-05 06:00 UTC = 02:00 en La Paz → día lógico 2026-12-04.
    const archivedAt = Date.UTC(2026, 11, 5, 6, 0, 0);
    const habit = buildHabit("Leer", { schedule: { type: "daily" } }, { archivedAt });
    expect(habitArchivedDate(habit, TIME)).toBe("2026-12-04");
  });

  it("eliminar lo saca del historial", () => {
    const habit = buildHabit("Leer", { schedule: { type: "daily" } }, { deletedAt: 1 });
    expect(isActive(habit, d("2026-12-04"), TIME)).toBe(false);
  });
});

describe("isDue (SPEC §3.2)", () => {
  const daily = buildHabit("Pasear", { schedule: { type: "daily" } });
  const weekdays = buildHabit("Gym", { schedule: { type: "weekdays", days: [1, 3, 5] } });
  const perWeek = buildHabit("Leer", { schedule: { type: "perWeek", times: 3 } });
  const quit = quitHabit("Fumar");

  it("daily siempre, salvo descanso", () => {
    expect(isDue(daily, d("2026-12-02"), { isRestDay: false, settings: TIME })).toBe(true);
    expect(isDue(daily, d("2026-12-02"), { isRestDay: true, settings: TIME })).toBe(false);
  });

  it("weekdays solo los días de la lista", () => {
    expect(isDue(weekdays, d("2026-11-30"), { isRestDay: false, settings: TIME })).toBe(true); // lunes
    expect(isDue(weekdays, d("2026-12-01"), { isRestDay: false, settings: TIME })).toBe(false); // martes
  });

  it("perWeek nunca es debido un día concreto", () => {
    expect(isDue(perWeek, d("2026-12-02"), { isRestDay: false, settings: TIME })).toBe(false);
  });

  it("los hábitos malos no son 'debidos'", () => {
    expect(isDue(quit, d("2026-12-02"), { isRestDay: false, settings: TIME })).toBe(false);
  });
});

describe("crédito (SPEC §3.2)", () => {
  it("check: todo o nada", () => {
    expect(creditFor({ kind: "check" }, 0)).toBe(0);
    expect(creditFor({ kind: "check" }, 1)).toBe(1);
  });

  it("duración: proporcional con tope 1", () => {
    const measure = { kind: "duration", targetMin: 10 } as const;
    expect(creditFor(measure, 5)).toBe(0.5);
    expect(creditFor(measure, 10)).toBe(1);
    expect(creditFor(measure, 25)).toBe(1);
    expect(isFulfilled(measure, 9)).toBe(false);
    expect(isFulfilled(measure, 10)).toBe(true);
  });

  it("cantidad: proporcional al objetivo", () => {
    const measure = { kind: "count", target: 8, unit: "vasos" } as const;
    expect(creditFor(measure, 4)).toBe(0.5);
    expect(creditFor(measure, 8)).toBe(1);
  });

  it("cantidad con objetivo 0 (hábitos quit) se considera cumplida", () => {
    expect(creditFor({ kind: "count", target: 0, unit: "cigarrillos" }, 1)).toBe(1);
  });
});

describe("registros", () => {
  it("check cuenta el día una sola vez", () => {
    const logs = [log("h", "2026-12-02"), log("h", "2026-12-02")];
    expect(sumLogValues({ kind: "check" }, logs)).toBe(1);
  });

  it("duración y cantidad se suman", () => {
    const logs = [log("h", "2026-12-02", 5), log("h", "2026-12-02", 7)];
    expect(sumLogValues({ kind: "duration", targetMin: 10 }, logs)).toBe(12);
  });

  it("separa unidades cubiertas y no cubiertas", () => {
    const logs = [
      log("h", "2026-12-02", 3, { coveredUnits: 1 }),
      log("h", "2026-12-02", 2, { coveredUnits: 2 }),
    ];
    expect(fallUnits(logs)).toBe(5);
    expect(coveredUnits(logs)).toBe(3);
    expect(uncoveredUnits(logs)).toBe(2);
  });

  it("liveLogs descarta los borrados", () => {
    const logs = [log("h", "2026-12-02"), { ...log("h", "2026-12-02"), deletedAt: 1 }];
    expect(liveLogs(logs)).toHaveLength(1);
  });

  it("indexLogs agrupa por hábito y fecha", () => {
    const index = indexLogs([
      log("h1", "2026-12-02"),
      log("h1", "2026-12-03"),
      log("h2", "2026-12-02"),
      { ...log("h1", "2026-12-04"), deletedAt: 5 },
    ]);
    expect(index.forHabitOn("h1", d("2026-12-02"))).toHaveLength(1);
    expect(index.datesWithLogs("h1")).toEqual(["2026-12-02", "2026-12-03"]);
    expect(index.forHabitOn("h3", d("2026-12-02"))).toEqual([]);
  });

  it("restDaySet ignora los borrados", () => {
    const set = restDaySet([restDay("2026-12-06"), { ...restDay("2026-12-07"), deletedAt: 1 }]);
    expect(set.has(d("2026-12-06"))).toBe(true);
    expect(set.has(d("2026-12-07"))).toBe(false);
  });

  it("dayProgress distingue build de quit", () => {
    const leer = buildHabit("Leer", {
      schedule: { type: "daily" },
      measure: { kind: "duration", targetMin: 10 },
    });
    expect(dayProgress(leer, d("2026-12-02"), [log(leer.id, "2026-12-02", 5)])).toEqual({
      value: 5,
      credit: 0.5,
      uncovered: 0,
      covered: 0,
    });

    const fumar = quitHabit("Fumar");
    expect(
      dayProgress(fumar, d("2026-12-02"), [log(fumar.id, "2026-12-02", 2, { coveredUnits: 1 })]),
    ).toEqual({ value: 2, credit: 0, uncovered: 1, covered: 1 });
  });
});

describe("perWeek", () => {
  const gym = buildHabit(
    "Ejercitarme",
    { schedule: { type: "perWeek", times: 3 }, difficulty: 3 },
    { id: "h-gym" },
  );
  const weekDates = eachDay(d("2026-11-30"), d("2026-12-06"));

  it("solo cuentan los primeros N días con registro", () => {
    const index = indexLogs([
      log("h-gym", "2026-11-30"),
      log("h-gym", "2026-12-01"),
      log("h-gym", "2026-12-02"),
      log("h-gym", "2026-12-04"),
    ]);
    expect(perWeekCountingDates(gym, weekDates, index, TIME)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("el progreso acumula crédito con tope en la meta", () => {
    const index = indexLogs([log("h-gym", "2026-11-30"), log("h-gym", "2026-12-02")]);
    expect(perWeekProgress(gym, weekDates, index, TIME)).toEqual({
      done: 2,
      target: 3,
      remaining: 1,
    });
  });

  it("los días parciales suman su fracción", () => {
    const leer = buildHabit(
      "Leer",
      { schedule: { type: "perWeek", times: 2 }, measure: { kind: "duration", targetMin: 10 } },
      { id: "h-leer" },
    );
    const index = indexLogs([log("h-leer", "2026-11-30", 5), log("h-leer", "2026-12-02", 10)]);
    expect(perWeekProgress(leer, weekDates, index, TIME)).toEqual({
      done: 1.5,
      target: 2,
      remaining: 0.5,
    });
  });
});

describe("bloques del día (SPEC §4.1)", () => {
  it("mañana hasta 12:00, tarde hasta 19:00, noche el resto", () => {
    const bounds = { afternoon: "12:00", night: "19:00" };
    expect(blockAt("07:00", bounds)).toBe("morning");
    expect(blockAt("11:59", bounds)).toBe("morning");
    expect(blockAt("12:00", bounds)).toBe("afternoon");
    expect(blockAt("18:59", bounds)).toBe("afternoon");
    expect(blockAt("19:00", bounds)).toBe("night");
    expect(blockAt("23:30", bounds)).toBe("night");
  });
});
