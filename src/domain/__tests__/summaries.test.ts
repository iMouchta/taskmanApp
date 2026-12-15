import { describe, expect, it } from "vitest";

import { buildAdjust, buildGrant } from "../rewards";
import type { Habit, HabitLog, RestDay, Task, Transaction } from "../schemas";
import {
  dailySummary,
  formatPercent,
  formatUnits,
  monthlySummary,
  morningSummary,
  todayHeader,
  weeklyClose,
  weeklyPreview,
  type SummaryInput,
} from "../summaries";
import {
  account,
  buildHabit,
  d,
  log,
  quitHabit,
  restDay,
  reward,
  task,
  TIME,
  T0,
  transaction,
} from "./fixtures";

const PASEAR = buildHabit(
  "Pasear a mis perros",
  { schedule: { type: "daily" }, difficulty: 1, effectiveFrom: "2026-11-01" },
  { id: "h-pasear" },
);
const GYM = buildHabit(
  "Ejercitarme",
  { schedule: { type: "perWeek", times: 3 }, difficulty: 3, effectiveFrom: "2026-11-01" },
  { id: "h-gym" },
);
const FUMAR = quitHabit("Fumar", { difficulty: 3, effectiveFrom: "2026-11-01" }, { id: "h-fumar" });
const CIGARRILLO = reward({ id: "r-cig" });

function input(overrides: Partial<SummaryInput> = {}): SummaryInput {
  return {
    habits: overrides.habits ?? [PASEAR, GYM, FUMAR],
    logs: overrides.logs ?? ([] as HabitLog[]),
    restDays: overrides.restDays ?? ([] as RestDay[]),
    tasks: overrides.tasks ?? ([] as Task[]),
    rewards: overrides.rewards ?? [CIGARRILLO],
    ledger: overrides.ledger ?? [],
    accounts: overrides.accounts ?? [],
    transactions: overrides.transactions ?? ([] as Transaction[]),
    settings: overrides.settings ?? TIME,
  };
}

describe("formateo de textos", () => {
  it("porcentajes con un decimal cuando hace falta", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(86)).toBe("86 %");
    expect(formatPercent(64.8649)).toBe("64,9 %");
    expect(formatPercent(100)).toBe("100 %");
  });

  it("unidades en singular y plural", () => {
    expect(formatUnits(1, "cigarrillo")).toBe("1 cigarrillo");
    expect(formatUnits(2, "cigarrillo")).toBe("2 cigarrillos");
    expect(formatUnits(0, "cigarrillo")).toBe("0 cigarrillos");
  });
});

describe("resumen diario (SPEC §9.2)", () => {
  it("lista hasta 3 hábitos pendientes y las caídas", () => {
    const summary = dailySummary(
      d("2026-12-02"),
      input({ logs: [log("h-fumar", "2026-12-02", 2)] }),
    );
    expect(summary.pendingHabits.map((h) => h.name)).toEqual([
      "Pasear a mis perros",
      "Ejercitarme",
    ]);
    expect(summary.falls).toEqual([{ habitId: "h-fumar", name: "Fumar", units: 2, uncovered: 2 }]);
    expect(summary.text).toContain("Queda: Pasear a mis perros, Ejercitarme.");
    expect(summary.text).toContain("2 sin cubrir");
  });

  it("corta la lista en 3 y dice cuántos más", () => {
    const extra = [
      buildHabit(
        "Meditar",
        { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
        { id: "h-med" },
      ),
      buildHabit(
        "Estirar",
        { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
        { id: "h-est" },
      ),
      buildHabit(
        "Agua",
        { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
        { id: "h-agua" },
      ),
    ];
    const summary = dailySummary(d("2026-12-02"), input({ habits: [PASEAR, ...extra] as Habit[] }));
    expect(summary.pendingCount).toBe(4);
    expect(summary.text).toContain("y 1 más");
  });

  it("cuando todo está hecho lo dice sin regañar", () => {
    const logs = [log("h-pasear", "2026-12-02"), log("h-gym", "2026-12-02")];
    const summary = dailySummary(d("2026-12-02"), input({ habits: [PASEAR, GYM], logs }));
    expect(summary.pendingHabits).toHaveLength(0);
    expect(summary.text).toContain("Hábitos al día.");
  });

  it("cuenta las tareas de mañana y las vencidas", () => {
    const tasks = [
      task({ title: "Mañana", scheduledDate: d("2026-12-03") }),
      task({ title: "Vencida", dueDate: d("2026-11-30") }),
    ];
    const summary = dailySummary(d("2026-12-02"), input({ tasks }));
    expect(summary.tomorrowTaskCount).toBe(1);
    expect(summary.overdueTaskCount).toBe(1);
    expect(summary.text).toContain("Mañana tienes 1 tarea.");
  });

  it("marca el día de descanso", () => {
    const summary = dailySummary(d("2026-12-06"), input({ restDays: [restDay("2026-12-06")] }));
    expect(summary.text).toContain("Día de descanso.");
    expect(summary.pendingHabits.map((h) => h.name)).not.toContain("Pasear a mis perros");
  });
});

describe("resumen matinal", () => {
  it("cuenta hábitos y tareas del día", () => {
    const tasks = [task({ title: "Hoy", scheduledDate: d("2026-12-02") })];
    const summary = morningSummary(d("2026-12-02"), input({ tasks }));
    expect(summary.dueHabits.map((h) => h.name)).toEqual(["Pasear a mis perros", "Ejercitarme"]);
    expect(summary.text).toContain("2 hábitos hoy.");
    expect(summary.text).toContain("1 tarea.");
  });
});

describe("previa semanal (SPEC §9.2)", () => {
  it("dice cuánto falta para el siguiente tier", () => {
    const logs = [
      log("h-pasear", "2026-11-30"),
      log("h-pasear", "2026-12-01"),
      log("h-gym", "2026-11-30"),
    ];
    const preview = weeklyPreview(d("2026-12-06"), input({ logs }));
    expect(preview.weekId).toBe("2026-W49");
    expect(preview.nextTiers[0]).toMatchObject({ rewardId: "r-cig" });
    expect(preview.text).toContain("Semana 49");
    expect(preview.text).toContain("Te faltan");
  });

  it("cuando ya está en el mejor tier lo dice", () => {
    const logs = [
      ...[
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ].map((date) => log("h-pasear", date)),
      log("h-gym", "2026-11-30"),
      log("h-gym", "2026-12-02"),
      log("h-gym", "2026-12-04"),
    ];
    const preview = weeklyPreview(d("2026-12-06"), input({ logs }));
    expect(preview.score.percent).toBe(100);
    expect(preview.nextTiers).toHaveLength(0);
    expect(preview.text).toContain("Ya tienes el mejor tier.");
  });
});

describe("cierre semanal (SPEC §6.2)", () => {
  it("redacta el texto del SPEC: puntaje, recompensa y reserva", () => {
    const logs = [
      ...[
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ].map((date) => log("h-pasear", date)),
      log("h-gym", "2026-11-30"),
      log("h-gym", "2026-12-02"),
      log("h-gym", "2026-12-04"),
    ];
    const grant = buildGrant({
      reward: CIGARRILLO,
      weekId: "2026-W49",
      weekPercent: 100,
      now: T0,
      settings: TIME,
    });
    const ledger = [
      buildAdjust({ reward: CIGARRILLO, units: 1, id: "adj", now: T0, note: "saldo inicial" }),
      grant,
    ];
    const close = weeklyClose("2026-W49", input({ logs, ledger }));

    expect(close.score.percent).toBe(100);
    expect(close.grants[0]).toMatchObject({ units: 2, balance: 3 });
    expect(close.text).toBe("Semana 49: 100 %. Ganaste 2 cigarrillos. Reserva: 3.");
  });

  it("sin recompensa, el tono sigue siendo neutro", () => {
    const close = weeklyClose("2026-W49", input({ logs: [log("h-fumar", "2026-12-02", 3)] }));
    expect(close.text).toContain("Esta vez no hubo recompensa.");
  });

  it("señala el mejor y el peor hábito", () => {
    const logs = [
      ...[
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ].map((date) => log("h-pasear", date)),
    ];
    const close = weeklyClose("2026-W49", input({ logs }));
    expect(close.bestHabit?.name).toBe("Pasear a mis perros");
    expect(close.worstHabit?.name).toBe("Ejercitarme");
  });
});

describe("resumen mensual (SPEC §9.2)", () => {
  it("promedia el mes, elige la mejor semana y suma finanzas", () => {
    const logs = [
      log("h-pasear", "2026-12-01"),
      log("h-pasear", "2026-12-02"),
      log("h-gym", "2026-12-01"),
    ];
    const transactions = [
      transaction({ accountId: "a1", amount: 90000, date: "2026-12-05", type: "income" }),
      transaction({ accountId: "a1", amount: 25000, date: "2026-12-06", type: "expense" }),
    ];
    const summary = monthlySummary(
      "2026-12",
      input({
        logs,
        transactions,
        accounts: [account({ id: "a1", name: "Efectivo" })],
        restDays: [restDay("2026-12-20")],
      }),
    );

    expect(summary.monthId).toBe("2026-12");
    expect(summary.averagePercent).not.toBeNull();
    expect(summary.bestWeek).not.toBeNull();
    expect(summary.restDaysUsed).toBe(1);
    expect(summary.finance).toEqual({ income: 90000, expense: 25000, net: 65000 });
    expect(summary.cleanDays.find((c) => c.habitId === "h-fumar")?.days).toBeGreaterThan(0);
    expect(summary.text).toContain("diciembre de 2026");
    expect(summary.text).toContain("1 día de descanso.");
  });
});

describe("cabecera de Hoy (SPEC §11.1)", () => {
  it("devuelve el puntaje del día y la racha global", () => {
    const logs = ["2026-12-01", "2026-12-02", "2026-12-03"].map((date) => log("h-pasear", date));
    const header = todayHeader(d("2026-12-03"), 70, input({ habits: [PASEAR], logs }), 30);
    expect(header.date).toBe("2026-12-03");
    expect(header.score.percent).toBe(100);
    expect(header.streak.current).toBe(3);
  });
});
