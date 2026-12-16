import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Heatmap } from "@/components/heatmap/Heatmap";
import { asLogicalDate } from "@/domain/time";

import { resetClockStores } from "../clock";
import type { FluxDatabase } from "../db";
import {
  useAccountBalances,
  useDayScore,
  useHabitsForDay,
  useRewardStates,
  useSettings,
  useTaskViews,
  useToday,
} from "../hooks";
import { logsRepo, tasksRepo } from "../repos";
import { seedDevFixture, seedIfEmpty } from "../seed";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const TODAY = asLogicalDate("2026-12-02");
const TIME = { timezone: TZ, dayStartHour: 4 };

let database: FluxDatabase;

beforeEach(async () => {
  database = freshDatabase();
  resetClockStores();
  await seedIfEmpty({ timezone: TZ, startDate: TODAY }, context(database, T0));
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("useToday (SPEC §2.3)", () => {
  // Solo se fingen reloj y temporizadores: `setImmediate` y los microtasks
  // quedan reales, que es lo que usa IndexedDB para sus transacciones.
  beforeEach(() => {
    vi.useFakeTimers({
      now: T0,
      shouldAdvanceTime: true,
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("devuelve la fecha lógica de los ajustes", () => {
    // T0 = 2026-12-02 15:00 UTC → 11:00 en La Paz.
    const { result } = renderHook(() => useToday(TIME));
    expect(result.current).toBe("2026-12-02");
  });

  it("de madrugada sigue en el día anterior", () => {
    vi.setSystemTime(Date.UTC(2026, 11, 3, 6, 30)); // 02:30 en La Paz
    const { result } = renderHook(() => useToday(TIME));
    expect(result.current).toBe("2026-12-02");
  });

  it("cambia sola al cruzar la hora de corte", async () => {
    const { result } = renderHook(() => useToday(TIME));
    expect(result.current).toBe("2026-12-02");

    // 2026-12-03 04:00 en La Paz = 08:00 UTC.
    await act(async () => {
      vi.setSystemTime(Date.UTC(2026, 11, 3, 8, 0, 1));
      await vi.advanceTimersByTimeAsync(18 * 60 * 60 * 1000);
    });

    expect(result.current).toBe("2026-12-03");
  });

  it("sin ajustes todavía, devuelve null", () => {
    const { result } = renderHook(() => useToday(null));
    expect(result.current).toBeNull();
  });
});

describe("hooks de lectura en vivo", () => {
  it("useSettings entrega la fila sembrada", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current).toBeTruthy());
    expect(result.current!.timezone).toBe(TZ);
  });

  it("useHabitsForDay refleja un check nada más registrarlo", async () => {
    const { result } = renderHook(() => useHabitsForDay(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());

    const perros = result.current!.find((state) => state.habit.id === "hab-perros")!;
    expect(perros.due).toBe(true);
    expect(perros.credit).toBe(0);

    await act(async () => {
      await logsRepo.toggle(perros.habit, TODAY, TODAY, context(database, T0 + 1000));
    });

    await waitFor(() => {
      const updated = result.current!.find((state) => state.habit.id === "hab-perros")!;
      expect(updated.credit).toBe(1);
    });
  });

  it("useDayScore sube al cumplir un hábito", async () => {
    const { result } = renderHook(() => useDayScore(TODAY, TIME));
    await waitFor(() => expect(result.current).toBeDefined());
    const before = result.current!.percent;

    await act(async () => {
      const habit = (await database.habits.get("hab-perros"))!;
      await logsRepo.toggle(habit, TODAY, TODAY, context(database, T0 + 1000));
    });

    await waitFor(() => expect(result.current!.percent).not.toBe(before));
    expect(result.current!.percent).toBeGreaterThan(before ?? 0);
  });

  it("useTaskViews reparte las tareas y reacciona a completarlas", async () => {
    await tasksRepo.add({ title: "Hoy", scheduledDate: TODAY }, context(database, T0));
    const { result } = renderHook(() => useTaskViews(TODAY));

    await waitFor(() => expect(result.current?.today).toHaveLength(1));
    const task = result.current!.today[0]!;

    await act(async () => {
      await tasksRepo.complete(task.id, context(database, T0 + 1000));
    });

    await waitFor(() => expect(result.current!.today).toHaveLength(0));
    expect(result.current!.done).toHaveLength(1);
  });

  it("useRewardStates calcula el saldo de la reserva", async () => {
    const { result } = renderHook(() => useRewardStates());
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current![0]!.reward.id).toBe("rew-cigarrillo");
    expect(result.current![0]!.balance).toBe(0);
  });

  it("useAccountBalances aparece tras el fixture", async () => {
    const settings = (await seedIfEmpty({ timezone: TZ }, context(database, T0))).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 10 });

    const { result } = renderHook(() => useAccountBalances());
    await waitFor(() => expect(result.current?.length).toBe(2));
    expect(result.current!.every((entry) => Number.isInteger(entry.balance))).toBe(true);
  });
});

describe("heatmap", () => {
  it("dibuja un cuadro por día y describe el seleccionado", async () => {
    const settings = (await seedIfEmpty({ timezone: TZ }, context(database, T0))).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 14 });

    const { dayScores } = await import("@/domain/scoring");
    const habits = await database.habits.toArray();
    const logs = await database.habit_logs.toArray();
    const scores = dayScores(asLogicalDate("2026-11-19"), TODAY, {
      habits,
      logs,
      restDays: [],
      settings: TIME,
    });

    render(<Heatmap days={scores} selected={null} onSelect={() => {}} />);

    const cells = screen.getAllByRole("button");
    expect(cells).toHaveLength(scores.length);
    expect(cells[0]).toHaveAttribute("aria-label", expect.stringContaining("de noviembre"));
  });
});
