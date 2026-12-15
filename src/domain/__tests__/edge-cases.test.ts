import { describe, expect, it } from "vitest";

import { buildAdjust } from "../rewards";
import { replayLedger } from "../rewards";
import type { HabitLog, RestDay, Task, Transaction } from "../schemas";
import { globalStreak, habitStreak, quitMetrics } from "../streaks";
import {
  dailySummary,
  monthlySummary,
  morningSummary,
  todayHeader,
  weeklyClose,
  weeklyPreview,
  type SummaryInput,
} from "../summaries";
import { complete, daysOverdue, postpone, taskViews } from "../tasks";
import { buildHabit, d, log, quitHabit, restDay, reward, task, TIME, T0 } from "./fixtures";

const PASEAR = buildHabit(
  "Pasear",
  { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
  { id: "h-p" },
);
const GYM = buildHabit(
  "Ejercitarme",
  { schedule: { type: "perWeek", times: 2 }, difficulty: 3, effectiveFrom: "2026-11-01" },
  { id: "h-gym" },
);

function input(overrides: Partial<SummaryInput> = {}): SummaryInput {
  return {
    habits: overrides.habits ?? [],
    logs: overrides.logs ?? ([] as HabitLog[]),
    restDays: overrides.restDays ?? ([] as RestDay[]),
    tasks: overrides.tasks ?? ([] as Task[]),
    rewards: overrides.rewards ?? [],
    ledger: overrides.ledger ?? [],
    accounts: overrides.accounts ?? [],
    transactions: overrides.transactions ?? ([] as Transaction[]),
    settings: overrides.settings ?? TIME,
  };
}

describe("resúmenes sin datos", () => {
  it("el resumen diario de un día vacío no inventa nada", () => {
    const summary = dailySummary(d("2026-12-02"), input());
    expect(summary.score.percent).toBeNull();
    expect(summary.pendingHabits).toHaveLength(0);
    expect(summary.falls).toHaveLength(0);
    expect(summary.text).toBe("");
  });

  it("el resumen matinal sin hábitos lo dice", () => {
    const summary = morningSummary(d("2026-12-02"), input());
    expect(summary.text).toContain("Sin hábitos pendientes.");
  });

  it("el matinal de un día de descanso lo anuncia", () => {
    const summary = morningSummary(
      d("2026-12-06"),
      input({ habits: [PASEAR], restDays: [restDay("2026-12-06")] }),
    );
    expect(summary.text).toContain("Hoy es día de descanso.");
    expect(summary.dueHabits).toHaveLength(0);
  });

  it("el mensual sin movimientos ni registros devuelve nulos", () => {
    const summary = monthlySummary("2026-12", input());
    expect(summary.averagePercent).toBeNull();
    expect(summary.bestWeek).toBeNull();
    expect(summary.habitRates).toHaveLength(0);
    expect(summary.finance).toEqual({ income: 0, expense: 0, net: 0 });
    expect(summary.restDaysUsed).toBe(0);
  });

  it("la previa semanal sin hábitos no promete recompensas", () => {
    const preview = weeklyPreview(d("2026-12-06"), input({ rewards: [reward({ id: "r" })] }));
    expect(preview.score.percent).toBeNull();
    expect(preview.text).toContain("—");
  });

  it("el cierre con un solo hábito no inventa 'peor hábito'", () => {
    const close = weeklyClose(
      "2026-W49",
      input({ habits: [PASEAR], logs: [log("h-p", "2026-11-30")] }),
    );
    expect(close.bestHabit?.habitId).toBe("h-p");
    expect(close.worstHabit).toBeNull();
  });

  it("un perWeek ya cumplido deja de aparecer como pendiente", () => {
    const logs = [log("h-gym", "2026-11-30"), log("h-gym", "2026-12-01")];
    const summary = dailySummary(d("2026-12-02"), input({ habits: [GYM], logs }));
    expect(summary.pendingHabits).toHaveLength(0);
  });

  it("todayHeader usa 180 días de historia por defecto", () => {
    const header = todayHeader(d("2026-12-02"), 70, input({ habits: [PASEAR] }));
    expect(header.score.percent).toBe(0);
    expect(header.streak.current).toBe(0);
  });
});

describe("rachas en los extremos", () => {
  it("antes de que el hábito existiera no hay racha", () => {
    const nuevo = buildHabit(
      "Nuevo",
      { schedule: { type: "daily" }, effectiveFrom: "2026-12-10" },
      { id: "h-n" },
    );
    expect(
      habitStreak(nuevo, d("2026-12-02"), {
        habits: [nuevo],
        logs: [],
        restDays: [],
        settings: TIME,
      }),
    ).toEqual({ current: 0, best: 0 });
  });

  it("un perWeek sin semanas activas tampoco", () => {
    const futuro = buildHabit(
      "Futuro",
      { schedule: { type: "perWeek", times: 3 }, effectiveFrom: "2026-12-20" },
      { id: "h-f" },
    );
    expect(
      habitStreak(futuro, d("2026-12-02"), {
        habits: [futuro],
        logs: [],
        restDays: [],
        settings: TIME,
      }),
    ).toEqual({ current: 0, best: 0 });
  });

  it("globalStreak sin puntajes devuelve cero", () => {
    expect(globalStreak([], 70, d("2026-12-02"))).toEqual({ current: 0, best: 0 });
  });

  it("quitMetrics ignora los días futuros del historial", () => {
    const fumar = quitHabit("Fumar", { effectiveFrom: "2026-12-01" }, { id: "h-q" });
    const metrics = quitMetrics(fumar, d("2026-12-03"), {
      habits: [fumar],
      logs: [log("h-q", "2026-12-05", 1)],
      restDays: [],
      settings: TIME,
    });
    expect(metrics.cleanDays).toBe(3);
    expect(metrics.daysSinceLastFall).toBeNull();
  });
});

describe("otros bordes", () => {
  it("un ajuste negativo baja el saldo sin tope", () => {
    const r = reward({ id: "r-neg" });
    const entries = [
      buildAdjust({ reward: r, units: 3, id: "a1", now: T0, note: "inicial" }),
      buildAdjust({ reward: r, units: -2, id: "a2", now: T0 + 1000, note: "corrección" }),
    ];
    expect(replayLedger("r-neg", entries, { maxStock: 6 }).balance).toBe(1);
  });

  it("daysOverdue con plazo futuro es cero", () => {
    expect(daysOverdue(task({ title: "X", dueDate: d("2027-01-01") }), d("2026-12-02"))).toBe(0);
  });

  it("posponer una tarea sin fecha la programa para mañana", () => {
    const result = postpone(task({ title: "X" }), d("2026-12-02"), T0);
    expect(result.task.scheduledDate).toBe("2026-12-03");
  });

  it("las tareas completadas sin fecha siguen apareciendo en Hechas", () => {
    const hecha = complete(task({ title: "Suelta" }), T0);
    const views = taskViews([hecha], d("2026-12-02"));
    expect(views.done).toHaveLength(1);
  });
});
