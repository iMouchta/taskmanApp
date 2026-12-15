import { describe, expect, it } from "vitest";

import {
  dayScore,
  dayScores,
  fulfillmentRate,
  heatLevel,
  projection,
  weekScore,
  weekdayPerformance,
  type ScoringInput,
} from "../scoring";
import type { Habit, HabitLog, RestDay } from "../schemas";
import { buildHabit, d, log, quitHabit, restDay, TIME } from "./fixtures";

/**
 * Escenario de SPEC §5.3:
 * Pasear (daily, check, w = 10) · Ejercitarme (perWeek 3, check, w = 30)
 * Leer (perWeek 1, duración 10 min, w = 10) · Fumar (quit, w = 30)
 */
function scenario() {
  const pasear = buildHabit(
    "Pasear a mis perros",
    { schedule: { type: "daily" }, measure: { kind: "check" }, difficulty: 1 },
    { id: "h-pasear" },
  );
  const ejercicio = buildHabit(
    "Ejercitarme",
    { schedule: { type: "perWeek", times: 3 }, measure: { kind: "check" }, difficulty: 3 },
    { id: "h-ejercicio" },
  );
  const leer = buildHabit(
    "Leer",
    {
      schedule: { type: "perWeek", times: 1 },
      measure: { kind: "duration", targetMin: 10 },
      difficulty: 1,
    },
    { id: "h-leer" },
  );
  const fumar = quitHabit("Fumar", { difficulty: 3 }, { id: "h-fumar" });
  return { pasear, ejercicio, leer, fumar, habits: [pasear, ejercicio, leer, fumar] };
}

function input(habits: Habit[], logs: HabitLog[], restDays: RestDay[] = []): ScoringInput {
  return { habits, logs, restDays, settings: TIME };
}

describe("heatLevel (SPEC §5.1)", () => {
  it("sigue los cortes exactos", () => {
    expect(heatLevel(null)).toBeNull();
    expect(heatLevel(0)).toBe(0);
    expect(heatLevel(0.1)).toBe(1);
    expect(heatLevel(39.9)).toBe(1);
    expect(heatLevel(40)).toBe(2);
    expect(heatLevel(69.9)).toBe(2);
    expect(heatLevel(70)).toBe(3);
    expect(heatLevel(89.9)).toBe(3);
    expect(heatLevel(90)).toBe(4);
    expect(heatLevel(100)).toBe(4);
  });
});

describe("dayScore — ejemplos de SPEC §5.3", () => {
  const { habits } = scenario();

  it("Día A: paseo ✓, sin ejercicio, sin lectura, sin caídas → 100 %", () => {
    const score = dayScore(d("2026-12-02"), input(habits, [log("h-pasear", "2026-12-02")]));
    expect(score.expected).toBe(40);
    expect(score.points).toBe(40);
    expect(score.percent).toBe(100);
    expect(score.level).toBe(4);
    expect(score.hasUncoveredFall).toBe(false);
  });

  it("Día B: paseo ✓, ejercicio ✓, 1 cigarrillo no cubierto → 14,3 %", () => {
    const score = dayScore(
      d("2026-12-02"),
      input(habits, [
        log("h-pasear", "2026-12-02"),
        log("h-ejercicio", "2026-12-02"),
        log("h-fumar", "2026-12-02", 1),
      ]),
    );
    expect(score.expected).toBe(70);
    expect(score.points).toBe(10);
    expect(score.percent).toBeCloseTo(14.2857, 3);
    expect(score.level).toBe(1);
    expect(score.hasUncoveredFall).toBe(true);
  });

  it("Día C: paseo ✗, leí 5 min, 1 cigarrillo cubierto → 70 %", () => {
    const score = dayScore(
      d("2026-12-02"),
      input(habits, [
        log("h-leer", "2026-12-02", 5),
        log("h-fumar", "2026-12-02", 1, { coveredUnits: 1 }),
      ]),
    );
    expect(score.expected).toBe(50);
    expect(score.points).toBe(35);
    expect(score.percent).toBe(70);
    expect(score.level).toBe(3);
    expect(score.hasUncoveredFall).toBe(false);
  });
});

describe("weekScore — ejemplo de SPEC §5.3", () => {
  const { habits } = scenario();
  // Semana 2026-W49: lunes 2026-11-30 … domingo 2026-12-06.
  const logs = [
    // Pasear: lunes a viernes (5 de 6 días debidos; el domingo es descanso).
    log("h-pasear", "2026-11-30"),
    log("h-pasear", "2026-12-01"),
    log("h-pasear", "2026-12-02"),
    log("h-pasear", "2026-12-03"),
    log("h-pasear", "2026-12-04"),
    // Ejercitarme: 2 de 3.
    log("h-ejercicio", "2026-11-30"),
    log("h-ejercicio", "2026-12-02"),
    // Leer: 1 de 1, completa.
    log("h-leer", "2026-12-01", 10),
    // Fumar: jueves 1 cubierto, sábado 2 no cubiertos, el resto limpio.
    log("h-fumar", "2026-12-03", 1, { coveredUnits: 1 }),
    log("h-fumar", "2026-12-05", 2),
  ];
  const rest = [restDay("2026-12-06")];

  it("reparte esperado y obtenido por hábito", () => {
    const week = weekScore("2026-W49", input(habits, logs, rest));
    const byId = Object.fromEntries(week.byHabit.map((h) => [h.habitId, h]));

    expect(byId["h-pasear"]).toMatchObject({ expected: 60, points: 50 });
    expect(byId["h-ejercicio"]).toMatchObject({ expected: 90, points: 60 });
    expect(byId["h-leer"]).toMatchObject({ expected: 10, points: 10 });
    expect(byId["h-fumar"]).toMatchObject({ expected: 210, points: 120 });
  });

  it("total 240 / 370 → 64,9 %", () => {
    const week = weekScore("2026-W49", input(habits, logs, rest));
    expect(week.points).toBe(240);
    expect(week.expected).toBe(370);
    expect(week.percent).toBeCloseTo(64.8649, 3);
    expect(week.start).toBe("2026-11-30");
    expect(week.end).toBe("2026-12-06");
  });

  it("el progreso perWeek queda a la vista", () => {
    const week = weekScore("2026-W49", input(habits, logs, rest));
    const ejercicio = week.byHabit.find((h) => h.habitId === "h-ejercicio");
    expect(ejercicio?.perWeek).toEqual({ done: 2, target: 3 });
  });
});

describe("casos borde del SPEC §13", () => {
  it("§13.5 — un hábito creado hoy no afecta días pasados", () => {
    const nuevo = buildHabit(
      "Meditar",
      { schedule: { type: "daily" }, effectiveFrom: "2026-12-05" },
      { id: "h-nuevo" },
    );
    const ayer = dayScore(d("2026-12-04"), input([nuevo], []));
    expect(ayer.percent).toBeNull();
    expect(ayer.expected).toBe(0);

    const hoy = dayScore(d("2026-12-05"), input([nuevo], []));
    expect(hoy.expected).toBe(10);
    expect(hoy.percent).toBe(0);
  });

  it("§13.6 — bajar un perWeek de 3 a 2 desde hoy no cambia las semanas anteriores", () => {
    const ejercicio = buildHabit(
      "Ejercitarme",
      { schedule: { type: "perWeek", times: 3 }, difficulty: 3 },
      { id: "h-ej" },
    );
    ejercicio.versions = [
      {
        effectiveFrom: d("2026-01-01"),
        schedule: { type: "perWeek", times: 3 },
        measure: { kind: "check" },
        difficulty: 3,
      },
      {
        effectiveFrom: d("2026-12-07"), // lunes de la semana siguiente
        schedule: { type: "perWeek", times: 2 },
        measure: { kind: "check" },
        difficulty: 3,
      },
    ];
    const logs = [log("h-ej", "2026-11-30"), log("h-ej", "2026-12-02")];
    const before = weekScore("2026-W49", input([ejercicio], logs));
    expect(before.expected).toBe(90); // 3 × 30
    expect(before.points).toBe(60);

    const after = weekScore("2026-W50", input([ejercicio], []));
    expect(after.expected).toBe(60); // 2 × 30
  });

  it("§13.7 — un día sin hábitos activos da celda vacía, no 0 %", () => {
    const score = dayScore(d("2026-12-05"), input([], []));
    expect(score.percent).toBeNull();
    expect(score.level).toBeNull();
  });

  it("§13.11 — dos registros de duración el mismo día se suman (5 + 7, meta 10)", () => {
    const leer = buildHabit(
      "Leer",
      { schedule: { type: "daily" }, measure: { kind: "duration", targetMin: 10 } },
      { id: "h-leer" },
    );
    const score = dayScore(
      d("2026-12-05"),
      input([leer], [log("h-leer", "2026-12-05", 5), log("h-leer", "2026-12-05", 7)]),
    );
    expect(score.expected).toBe(10);
    expect(score.points).toBe(10); // crédito tope 1
    expect(score.percent).toBe(100);
  });

  it("en un día de descanso los hábitos buenos no cuentan y los malos sí", () => {
    const { pasear, fumar } = scenario();
    const score = dayScore(
      d("2026-12-06"),
      input([pasear, fumar], [log(fumar.id, "2026-12-06", 1)], [restDay("2026-12-06")]),
    );
    expect(score.isRest).toBe(true);
    expect(score.expected).toBe(30); // solo Fumar
    expect(score.points).toBe(-30);
    expect(score.percent).toBe(0);
  });

  it("un hábito bueno hecho en día de descanso suma como bonus sin subir lo esperado", () => {
    const { pasear, fumar } = scenario();
    const score = dayScore(
      d("2026-12-06"),
      input([pasear, fumar], [log(pasear.id, "2026-12-06")], [restDay("2026-12-06")]),
    );
    expect(score.expected).toBe(30);
    expect(score.points).toBe(40); // 30 limpio + 10 de bonus
    expect(score.percent).toBe(100); // recortado a 100
  });

  it("weekdays solo es debido los días de la lista", () => {
    const h = buildHabit(
      "Ejercitarme",
      { schedule: { type: "weekdays", days: [1, 3, 5] }, difficulty: 2 },
      { id: "h-wd" },
    );
    expect(dayScore(d("2026-11-30"), input([h], [])).expected).toBe(20); // lunes
    expect(dayScore(d("2026-12-01"), input([h], [])).expected).toBe(0); // martes
    expect(dayScore(d("2026-12-01"), input([h], [log("h-wd", "2026-12-01")])).points).toBe(20);
  });

  it("los hábitos archivados dejan de contar desde su día", () => {
    const archivedAt = Date.UTC(2026, 11, 5, 18, 0, 0); // 14:00 en La Paz → día lógico 2026-12-05
    const h = buildHabit("Leer", { schedule: { type: "daily" } }, { id: "h-arch", archivedAt });
    expect(dayScore(d("2026-12-04"), input([h], [])).expected).toBe(10);
    expect(dayScore(d("2026-12-05"), input([h], [])).expected).toBe(0);
  });

  it("los hábitos eliminados desaparecen del historial", () => {
    const h = buildHabit("Leer", { schedule: { type: "daily" } }, { id: "h-del", deletedAt: 1 });
    expect(dayScore(d("2026-12-04"), input([h], [log("h-del", "2026-12-04")])).percent).toBeNull();
  });

  it("los registros eliminados no suman", () => {
    const h = buildHabit("Leer", { schedule: { type: "daily" } }, { id: "h-x" });
    const deleted = { ...log("h-x", "2026-12-04"), deletedAt: 123 };
    expect(dayScore(d("2026-12-04"), input([h], [deleted])).points).toBe(0);
  });
});

describe("dayScores y estadísticas", () => {
  it("devuelve un puntaje por día del rango", () => {
    const { pasear } = scenario();
    const scores = dayScores(
      d("2026-12-01"),
      d("2026-12-05"),
      input([pasear], [log(pasear.id, "2026-12-03")]),
    );
    expect(scores).toHaveLength(5);
    expect(scores.map((s) => s.percent)).toEqual([0, 0, 100, 0, 0]);
  });

  it("fulfillmentRate cuenta días debidos y cumplidos", () => {
    const { pasear } = scenario();
    const rate = fulfillmentRate(
      pasear,
      d("2026-12-01"),
      d("2026-12-04"),
      input([pasear], [log(pasear.id, "2026-12-01"), log(pasear.id, "2026-12-03")]),
    );
    expect(rate).toEqual({ due: 4, done: 2, rate: 50 });
  });

  it("weekdayPerformance separa por día de la semana", () => {
    const { pasear } = scenario();
    const perf = weekdayPerformance(
      pasear,
      d("2026-11-30"),
      d("2026-12-06"),
      input([pasear], [log(pasear.id, "2026-11-30")]),
    );
    expect(perf[0]).toMatchObject({ weekday: 1, due: 1, done: 1, rate: 100 });
    expect(perf[1]).toMatchObject({ weekday: 2, due: 1, done: 0, rate: 0 });
  });
});

describe("projection (SPEC §5.2)", () => {
  it("dice cuántas veces falta cumplir un perWeek", () => {
    const { habits, ejercicio } = scenario();
    // Miércoles de W49, con 1 de 3 ejercicios hechos.
    const proj = projection(
      d("2026-12-02"),
      90,
      input(habits, [
        log("h-pasear", "2026-11-30"),
        log("h-pasear", "2026-12-01"),
        log("h-pasear", "2026-12-02"),
        log("h-ejercicio", "2026-11-30"),
      ]),
    );
    const sugerencia = proj.suggestions.find((s) => s.habitId === ejercicio.id);
    expect(sugerencia?.times).toBe(2);
    expect(proj.reachable).toBe(true);
    expect(proj.targetPercent).toBe(90);
  });

  it("marca inalcanzable lo que ya no da", () => {
    const { habits } = scenario();
    // Domingo con caídas fuertes: el 90 % ya no se puede.
    const logs = [log("h-fumar", "2026-12-05", 5)];
    const proj = projection(d("2026-12-06"), 90, input(habits, logs));
    expect(proj.reachable).toBe(false);
  });

  it("alreadyThere cuando el objetivo ya está cubierto", () => {
    const pasear = buildHabit("Pasear", { schedule: { type: "daily" } }, { id: "h-p" });
    const logs = [
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ].map((date) => log("h-p", date));
    const proj = projection(d("2026-12-06"), 70, input([pasear], logs));
    expect(proj.currentPercent).toBe(100);
    expect(proj.alreadyThere).toBe(true);
    expect(proj.pointsNeeded).toBe(0);
  });
});
