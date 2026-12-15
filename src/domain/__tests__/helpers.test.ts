import { describe, expect, it } from "vitest";

import { activeHabits, blockAt, liveLogs } from "../habits";
import { formatAmount, formatAmountPlain, parseAmount } from "../money";
import { nextTier, sortedTiers, unitsForPercent } from "../rewards";
import { dayScore, weekScoreOf } from "../scoring";
import { liveTasks, sortSubtasks, taskViews } from "../tasks";
import {
  compareLogicalDates,
  endOfWeek,
  isAfter,
  isBefore,
  isSameOrAfter,
  isSameOrBefore,
  maxLogicalDate,
  minLogicalDate,
  startOfWeek,
} from "../time";
import { buildHabit, d, log, quitHabit, task, TIME } from "./fixtures";

describe("comparación de fechas lógicas", () => {
  const a = d("2026-12-01");
  const b = d("2026-12-05");

  it("ordena como strings", () => {
    expect(compareLogicalDates(a, b)).toBe(-1);
    expect(compareLogicalDates(b, a)).toBe(1);
    expect(compareLogicalDates(a, a)).toBe(0);
  });

  it("min y max", () => {
    expect(minLogicalDate(a, b)).toBe(a);
    expect(minLogicalDate(b, a)).toBe(a);
    expect(maxLogicalDate(a, b)).toBe(b);
    expect(maxLogicalDate(b, a)).toBe(b);
  });

  it("antes y después", () => {
    expect(isBefore(a, b)).toBe(true);
    expect(isBefore(b, a)).toBe(false);
    expect(isAfter(b, a)).toBe(true);
    expect(isAfter(a, b)).toBe(false);
    expect(isSameOrBefore(a, a)).toBe(true);
    expect(isSameOrBefore(b, a)).toBe(false);
    expect(isSameOrAfter(a, a)).toBe(true);
    expect(isSameOrAfter(a, b)).toBe(false);
  });

  it("inicio y fin de semana", () => {
    expect(startOfWeek(d("2026-12-05"))).toBe("2026-11-30");
    expect(endOfWeek(d("2026-11-30"))).toBe("2026-12-06");
  });
});

describe("filtros de entidades vivas", () => {
  it("activeHabits respeta el inicio y el borrado", () => {
    const vigente = buildHabit("Leer", {
      schedule: { type: "daily" },
      effectiveFrom: "2026-11-01",
    });
    const futuro = buildHabit("Nuevo", {
      schedule: { type: "daily" },
      effectiveFrom: "2026-12-10",
    });
    const borrado = buildHabit(
      "Viejo",
      { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
      { deletedAt: 1 },
    );
    const result = activeHabits([vigente, futuro, borrado], d("2026-12-02"), TIME);
    expect(result.map((habit) => habit.name)).toEqual(["Leer"]);
  });

  it("liveLogs y liveTasks descartan lo borrado", () => {
    expect(liveLogs([{ ...log("h", "2026-12-02"), deletedAt: 1 }])).toHaveLength(0);
    expect(liveTasks([task({ title: "X", deletedAt: 1 })])).toHaveLength(0);
  });

  it("sortSubtasks ordena por `order`", () => {
    const subtasks = [
      { id: "b", title: "B", done: false, order: 1 },
      { id: "a", title: "A", done: false, order: 0 },
    ];
    expect(sortSubtasks(subtasks).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("taskViews con la lista vacía devuelve vistas vacías", () => {
    const views = taskViews([], d("2026-12-02"));
    expect(views).toEqual({ today: [], upcoming: [], later: [], inbox: [], done: [] });
  });
});

describe("puntaje por fecha", () => {
  it("weekScoreOf usa la semana de la fecha dada", () => {
    const pasear = buildHabit(
      "Pasear",
      { schedule: { type: "daily" }, effectiveFrom: "2026-11-01" },
      { id: "h-p" },
    );
    const week = weekScoreOf(d("2026-12-02"), {
      habits: [pasear],
      logs: [log("h-p", "2026-12-01")],
      restDays: [],
      settings: TIME,
    });
    expect(week.weekId).toBe("2026-W49");
    expect(week.start).toBe("2026-11-30");
  });

  it("un hábito malo con caída totalmente cubierta no resta", () => {
    const fumar = quitHabit("Fumar", { effectiveFrom: "2026-11-01" }, { id: "h-f" });
    const score = dayScore(d("2026-12-02"), {
      habits: [fumar],
      logs: [log("h-f", "2026-12-02", 2, { coveredUnits: 2 })],
      restDays: [],
      settings: TIME,
    });
    expect(score.points).toBe(30);
    expect(score.hasUncoveredFall).toBe(false);
  });
});

describe("detalles de dinero y recompensas", () => {
  it("parseAmount con solo separador decimal", () => {
    expect(parseAmount(",5")).toBe(50);
    expect(parseAmount(".25")).toBe(25);
  });

  it("formatAmountPlain agrupa los miles", () => {
    expect(formatAmountPlain(123456789)).toBe("1.234.567,89");
    expect(formatAmount(0, "USD")).toContain("0,00");
  });

  it("sortedTiers no muta la entrada", () => {
    const tiers = [
      { minWeekPercent: 90, units: 2 },
      { minWeekPercent: 70, units: 1 },
    ];
    expect(sortedTiers(tiers).map((tier) => tier.minWeekPercent)).toEqual([70, 90]);
    expect(tiers[0]!.minWeekPercent).toBe(90);
  });

  it("sin tiers no hay unidades ni siguiente tier", () => {
    expect(unitsForPercent([], 100)).toBe(0);
    expect(nextTier([], 50)).toBeNull();
  });

  it("blockAt con límites personalizados", () => {
    expect(blockAt("11:00", { afternoon: "10:00", night: "16:00" })).toBe("afternoon");
    expect(blockAt("09:00", { afternoon: "10:00", night: "16:00" })).toBe("morning");
  });
});
