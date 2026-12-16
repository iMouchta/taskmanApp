/**
 * Rendimiento del heatmap (PLAN fase 11): 120 días deben calcularse muy por
 * debajo de 30 ms incluso en una CPU cuatro veces más lenta, así que aquí el
 * presupuesto es 7,5 ms (30 / 4) sobre esta máquina.
 *
 * No es un microbenchmark: es una red que avisa si el cálculo se vuelve
 * cuadrático. Se queda con la pasada **más rápida** de varias, porque el resto
 * de la suite corre en paralelo y la mediana recoge el ruido de los otros
 * workers, no el coste del algoritmo.
 */
import { describe, expect, it } from "vitest";

import { dayScores } from "../scoring";
import type { Habit, HabitLog, RestDay } from "../schemas";
import { addDays, asLogicalDate, eachDay, type TimeSettings } from "../time";

const SETTINGS: TimeSettings = { timezone: "America/La_Paz", dayStartHour: 4 };
const TODAY = asLogicalDate("2026-12-15");
const FROM = addDays(TODAY, -119);
/** 30 ms con la CPU ×4 más lenta de DevTools ≈ 7,5 ms aquí. */
const BUDGET_MS = 7.5;

function habits(count: number): Habit[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `hab-${index}`,
    name: `Hábito ${index}`,
    emoji: "✦",
    polarity: index % 5 === 0 ? ("quit" as const) : ("build" as const),
    categoryId: null,
    routineId: null,
    order: index,
    tone: "cyan" as const,
    versions: [
      {
        effectiveFrom: FROM,
        schedule:
          index % 3 === 0
            ? ({ type: "daily" } as const)
            : index % 3 === 1
              ? ({ type: "perWeek", times: 3 } as const)
              : ({ type: "weekdays", days: [1, 3, 5] } as const),
        measure:
          index % 5 === 0
            ? ({ kind: "count", target: 1, unit: "unidades" } as const)
            : ({ kind: "check" } as const),
        difficulty: ((index % 3) + 1) as 1 | 2 | 3,
      },
    ],
    reminders: [],
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  }));
}

function logs(list: Habit[]): HabitLog[] {
  const out: HabitLog[] = [];
  let seq = 0;
  for (const date of eachDay(FROM, TODAY)) {
    for (const habit of list) {
      // Dos de cada tres días registrados: suficiente para un caso realista.
      if (seq % 3 === 0) {
        seq += 1;
        continue;
      }
      out.push({
        id: `log-${seq}`,
        habitId: habit.id,
        date,
        value: 1,
        coveredUnits: 0,
        source: "app",
        occurredAt: 0,
        createdAt: 0,
        updatedAt: 0,
        deletedAt: null,
      });
      seq += 1;
    }
  }
  return out;
}

function restDays(): RestDay[] {
  return eachDay(FROM, TODAY)
    .filter((_, index) => index % 30 === 0)
    .map((date, index) => ({
      id: `rest-${index}`,
      date,
      reason: null,
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
    }));
}

function fastestMs(run: () => void, passes: number): number {
  let best = Infinity;
  for (let i = 0; i < passes; i += 1) {
    const start = performance.now();
    run();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

describe("rendimiento del heatmap", () => {
  it(`calcula 120 días con 8 hábitos en menos de ${BUDGET_MS} ms`, () => {
    const list = habits(8);
    const input = { habits: list, logs: logs(list), restDays: restDays(), settings: SETTINGS };

    // Una pasada de calentamiento: la primera paga la compilación del JIT.
    dayScores(FROM, TODAY, input);
    const fastest = fastestMs(() => void dayScores(FROM, TODAY, input), 11);

    expect(dayScores(FROM, TODAY, input)).toHaveLength(120);
    expect(fastest).toBeLessThan(BUDGET_MS);
  });

  it("escala de forma lineal al doblar los hábitos", () => {
    const small = habits(8);
    const large = habits(16);
    const smallInput = {
      habits: small,
      logs: logs(small),
      restDays: restDays(),
      settings: SETTINGS,
    };
    const largeInput = {
      habits: large,
      logs: logs(large),
      restDays: restDays(),
      settings: SETTINGS,
    };

    dayScores(FROM, TODAY, smallInput);
    dayScores(FROM, TODAY, largeInput);

    const smallMs = fastestMs(() => void dayScores(FROM, TODAY, smallInput), 11);
    const largeMs = fastestMs(() => void dayScores(FROM, TODAY, largeInput), 11);

    // Con el doble de hábitos, menos del cuádruple de tiempo: no es cuadrático.
    // El margen es amplio porque en tiempos de microsegundos el ruido manda.
    expect(largeMs).toBeLessThan(Math.max(smallMs * 4, 1));
  });
});
