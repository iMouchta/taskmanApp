/**
 * Criterio de aceptación de la Fase 9: los números que muestran las pantallas
 * de progreso y de resumen son exactamente los de `src/domain/summaries.ts`
 * (y de `scoring.ts`) para el fixture de desarrollo.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fulfillmentRate, dayScores, weekScore } from "@/domain/scoring";
import type {
  Habit,
  HabitLog,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Settings,
  Task,
  Transaction,
  Account,
} from "@/domain/schemas";
import {
  dailySummary,
  monthlySummary,
  weeklyClose,
  weeklyPreview,
  type SummaryInput,
} from "@/domain/summaries";
import {
  addDays,
  asLogicalDate,
  monthId as monthIdOf,
  weekId as weekIdOf,
  type LogicalDate,
} from "@/domain/time";

import type { FluxDatabase } from "../db";
import {
  buildProgress,
  useDailySummary,
  useMonthlySummary,
  useProgress,
  useWeeklyCloseSummary,
} from "../hooks";
import { seedDevFixture, seedIfEmpty } from "../seed";
import { settingsRepo } from "../repos";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const TODAY = asLogicalDate("2026-12-02");
const TIME = { timezone: TZ, dayStartHour: 4 };

let database: FluxDatabase;
let settings: Settings;

/** Lee la base cruda y arma lo que piden los cálculos del dominio. */
async function readInput(): Promise<SummaryInput> {
  const alive = <T extends { deletedAt: number | null }>(rows: T[]): T[] =>
    rows.filter((row) => row.deletedAt === null);

  return {
    // Mismo orden que los hooks: `byHabit` sigue el orden de entrada.
    habits: alive((await database.habits.toArray()) as Habit[]).sort(
      (a, b) => a.order - b.order || a.createdAt - b.createdAt,
    ),
    logs: alive((await database.habit_logs.toArray()) as HabitLog[]),
    restDays: alive((await database.rest_days.toArray()) as RestDay[]),
    tasks: alive((await database.tasks.toArray()) as Task[]),
    rewards: alive((await database.rewards.toArray()) as Reward[]),
    ledger: alive((await database.reward_ledger.toArray()) as RewardLedgerEntry[]),
    accounts: alive((await database.accounts.toArray()) as Account[]),
    transactions: alive((await database.transactions.toArray()) as Transaction[]),
    settings: TIME,
  };
}

beforeEach(async () => {
  database = freshDatabase();
  await seedIfEmpty({ timezone: TZ, startDate: TODAY }, context(database, T0));
  settings = (await settingsRepo.read(context(database, T0)))!;
  await seedDevFixture({ today: TODAY, settings, database, now: T0 });
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("pantallas de resumen · mismos números que summaries.ts", () => {
  it("el resumen del día coincide con dailySummary", async () => {
    const expected = dailySummary(TODAY, await readInput());
    const { result } = renderHook(() => useDailySummary(TODAY, TIME));

    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toEqual(expected);
  });

  it("el resumen de la semana coincide con weeklyClose", async () => {
    // La semana pasada ya está cerrada: es la que abre la notificación del lunes.
    const lastWeek = weekIdOf(addDays(TODAY, -7));
    const expected = weeklyClose(lastWeek, await readInput());
    const { result } = renderHook(() => useWeeklyCloseSummary(lastWeek, TIME));

    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toEqual(expected);
  });

  it("el resumen del mes coincide con monthlySummary", async () => {
    const month = monthIdOf(addDays(TODAY, -31));
    const expected = monthlySummary(month, await readInput());
    const { result } = renderHook(() => useMonthlySummary(month, TIME));

    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toEqual(expected);
    // El fixture tiene historia suficiente para que el mes diga algo.
    expect(expected.averagePercent).not.toBeNull();
  });

  it("la previa de la semana usa el mismo puntaje que la pantalla", async () => {
    const input = await readInput();
    const preview = weeklyPreview(TODAY, input);
    expect(preview.score.percent).toBe(weekScore(weekIdOf(TODAY), {
      habits: input.habits,
      logs: input.logs,
      restDays: input.restDays,
      settings: TIME,
    }).percent);
  });
});

describe("pantalla de progreso · mismos números que scoring.ts", () => {
  it("la tendencia diaria son los 30 últimos dayScores", async () => {
    const input = await readInput();
    const { result } = renderHook(() => useProgress(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());

    const expected = dayScores(addDays(TODAY, -29), TODAY, {
      habits: input.habits,
      logs: input.logs,
      restDays: input.restDays,
      settings: TIME,
    });

    expect(result.current!.daily).toEqual(expected);
    expect(result.current!.daily).toHaveLength(30);
  });

  it("la tendencia semanal son 12 semanas con el puntaje de weekScore", async () => {
    const input = await readInput();
    const { result } = renderHook(() => useProgress(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());

    const weekly = result.current!.weekly;
    expect(weekly).toHaveLength(12);
    expect(weekly.at(-1)!.weekId).toBe(weekIdOf(TODAY));

    for (const week of weekly) {
      const expected = weekScore(week.weekId, {
        habits: input.habits,
        logs: input.logs,
        restDays: input.restDays,
        settings: TIME,
      });
      expect(week.percent).toBe(expected.percent);
    }
  });

  it("la tasa por hábito coincide con fulfillmentRate", async () => {
    const input = await readInput();
    const { result } = renderHook(() => useProgress(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());

    const stats = result.current!.habits;
    expect(stats.length).toBeGreaterThan(0);

    for (const entry of stats) {
      const expected = fulfillmentRate(entry.habit, addDays(TODAY, -89), TODAY, {
        habits: input.habits,
        logs: input.logs,
        restDays: input.restDays,
        settings: TIME,
      });
      expect({ rate: entry.rate, due: entry.due, done: entry.done }).toEqual(expected);
    }
  });

  it("las unidades de un hábito malo cuadran con sus registros", async () => {
    const input = await readInput();
    const { result } = renderHook(() => useProgress(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());

    const quits = result.current!.quits;
    expect(quits.length).toBeGreaterThan(0);

    for (const entry of quits) {
      const logs = input.logs as HabitLog[];
      const mine = logs.filter((log) => log.habitId === entry.habit.id);
      const inWindow = (date: LogicalDate) =>
        entry.weeks.some((week) => week.weekId === weekIdOf(date));

      const units = mine
        .filter((log) => inWindow(log.date))
        .reduce((total, log) => total + log.value, 0);
      const covered = mine
        .filter((log) => inWindow(log.date))
        .reduce((total, log) => total + Math.min(log.coveredUnits, log.value), 0);

      const charted = entry.weeks.reduce(
        (total, week) => total + week.covered + week.uncovered,
        0,
      );
      expect(charted).toBe(units);
      expect(entry.weeks.reduce((total, week) => total + week.covered, 0)).toBe(covered);
      expect(entry.totalUncovered).toBe(units - covered);
    }
  });

  it("buildProgress es puro: los mismos datos dan el mismo resultado", async () => {
    const input = await readInput();
    const data = {
      habits: input.habits as Habit[],
      logs: input.logs as HabitLog[],
      restDays: input.restDays as RestDay[],
      tasks: input.tasks,
      rewards: input.rewards,
      ledger: input.ledger,
    };

    expect(buildProgress(TODAY, TIME, data)).toEqual(buildProgress(TODAY, TIME, data));
  });
});
