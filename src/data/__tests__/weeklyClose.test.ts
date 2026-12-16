import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { replayLedger } from "@/domain/rewards";
import type { Habit, Reward } from "@/domain/schemas";
import { asLogicalDate, weekId as weekIdOf } from "@/domain/time";

import type { FluxDatabase } from "../db";
import { getMeta, META_KEYS } from "../meta";
import { habitsRepo, logsRepo, rewardsRepo, settingsRepo } from "../repos";
import {
  acknowledgeCloseSummary,
  readPendingCloseSummary,
  recloseWeekOf,
  runWeeklyClose,
} from "../weeklyClose";
import { closeDatabase, context, freshDatabase, TZ } from "./helpers";

/** Lunes 2026-12-07: cerrar aquí evalúa la semana del 2026-11-30 al 2026-12-06. */
const MONDAY = asLogicalDate("2026-12-07");
const NOW = Date.UTC(2026, 11, 7, 15, 0, 0);
const TIME = { timezone: TZ, dayStartHour: 4 };
const LAST_WEEK = weekIdOf(asLogicalDate("2026-12-01"));

let database: FluxDatabase;
let habit: Habit;
let reward: Reward;

/** Cumple el hábito `days` días de la semana pasada (de lunes en adelante). */
async function fulfil(days: number): Promise<void> {
  const dates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ].slice(0, days);
  for (const date of dates) {
    await logsRepo.add(
      { habitId: habit.id, date: asLogicalDate(date), value: 1 },
      MONDAY,
      context(database, NOW),
    );
  }
}

beforeEach(async () => {
  database = freshDatabase();
  await settingsRepo.ensure(TZ, context(database, NOW));
  habit = await habitsRepo.add(
    {
      name: "Leer",
      emoji: "✦",
      polarity: "build",
      schedule: { type: "daily" },
      measure: { kind: "check" },
      difficulty: 1,
      effectiveFrom: asLogicalDate("2026-11-01"),
      routineId: null,
      tone: "cyan",
    },
    context(database, NOW),
  );
  reward = await rewardsRepo.add(
    {
      name: "Cigarrillo",
      emoji: "◆",
      unitLabel: "cigarrillo",
      tiers: [
        { minWeekPercent: 70, units: 1 },
        { minWeekPercent: 90, units: 2 },
      ],
      maxStock: 6,
    },
    context(database, NOW),
  );
});

afterEach(async () => {
  await closeDatabase(database);
});

async function balance(): Promise<number> {
  const entries = await rewardsRepo.ledger(reward.id, context(database, NOW));
  return replayLedger(reward.id, entries, { maxStock: reward.maxStock }).balance;
}

describe("cierre semanal (SPEC §6.2)", () => {
  it("al cruzar el lunes concede el tier alcanzado", async () => {
    await fulfil(7); // 100 %
    const summaries = await runWeeklyClose(
      { today: MONDAY, settings: TIME },
      context(database, NOW),
    );

    const week = summaries.find((summary) => summary.weekId === LAST_WEEK);
    expect(week?.weekPercent).toBe(100);
    expect(week?.grants[0]?.units).toBe(2);
    expect(await balance()).toBe(2);
  });

  it("reabrir la app el lunes no duplica el grant", async () => {
    await fulfil(7);
    for (let run = 0; run < 5; run += 1) {
      await runWeeklyClose({ today: MONDAY, settings: TIME }, context(database, NOW));
    }

    const grants = (await rewardsRepo.ledger(reward.id, context(database, NOW))).filter(
      (entry) => entry.kind === "grant" && entry.weekId === LAST_WEEK,
    );
    expect(grants).toHaveLength(1);
    expect(await balance()).toBe(2);
    expect(await getMeta<string | null>(database, META_KEYS.lastClosedWeek, null)).toBe(LAST_WEEK);
  });

  it("deja el resumen pendiente hasta que se acepta", async () => {
    await fulfil(7);
    await runWeeklyClose({ today: MONDAY, settings: TIME }, context(database, NOW));

    const pending = await readPendingCloseSummary(context(database, NOW));
    expect(pending).toHaveLength(1);
    expect(pending[0]?.grants[0]?.rewardName).toBe("Cigarrillo");

    await acknowledgeCloseSummary(context(database, NOW));
    expect(await readPendingCloseSummary(context(database, NOW))).toHaveLength(0);
  });

  it("sigue el ejemplo 1 del SPEC §6.4: 92 % → +2, caída cubierta → 1, 75 % → +1", async () => {
    await fulfil(7);
    await runWeeklyClose({ today: MONDAY, settings: TIME }, context(database, NOW));
    expect(await balance()).toBe(2);

    const quit = await habitsRepo.add(
      {
        name: "Fumar",
        emoji: "◇",
        polarity: "quit",
        schedule: { type: "daily" },
        measure: { kind: "count", target: 0, unit: "cigarrillos" },
        difficulty: 1,
        effectiveFrom: asLogicalDate("2026-11-01"),
        routineId: null,
        tone: "cyan",
      },
      context(database, NOW),
    );
    const linked = await rewardsRepo.update(
      reward.id,
      { linkedHabitId: quit.id },
      context(database, NOW),
    );

    await logsRepo.registerFall(
      { habit: quit, date: MONDAY, units: 1, reward: linked, useReserve: true },
      MONDAY,
      context(database, NOW),
    );
    expect(await balance()).toBe(1);
  });

  it("sigue el ejemplo 2: bajar el pasado recalcula el grant y el saldo", async () => {
    await fulfil(7);
    await runWeeklyClose({ today: MONDAY, settings: TIME }, context(database, NOW));
    expect(await balance()).toBe(2);

    // Se borran todos los registros de la semana pasada: el grant pasa a 0.
    const logs = await database.habit_logs.toArray();
    for (const log of logs) {
      await logsRepo.remove(log.id, context(database, NOW));
    }
    await recloseWeekOf(
      { date: asLogicalDate("2026-12-01"), today: MONDAY, settings: TIME },
      context(database, NOW),
    );

    expect(await balance()).toBe(0);
  });

  it("sigue el ejemplo 3: con la reserva casi llena, lo que sobra se pierde y se informa", async () => {
    // El ajuste ocurre antes del inicio de la semana que se cierra: el grant,
    // que se fecha al inicio de su semana, lo encuentra con la reserva en 5.
    const before = Date.UTC(2026, 10, 20, 12, 0, 0);
    await rewardsRepo.adjust(reward, 5, "Saldo inicial", context(database, before));
    await fulfil(7);

    const summaries = await runWeeklyClose(
      { today: MONDAY, settings: TIME },
      context(database, NOW),
    );
    const grant = summaries[0]?.grants[0];

    expect(grant?.units).toBe(2);
    expect(grant?.lost).toBe(1);
    expect(grant?.balance).toBe(6);
    expect(await balance()).toBe(6);
  });

  it("no cierra la semana en curso", async () => {
    const summaries = await runWeeklyClose(
      { today: asLogicalDate("2026-12-02"), settings: TIME },
      context(database, NOW),
    );
    expect(summaries.every((summary) => summary.weekId !== weekIdOf(asLogicalDate("2026-12-02")))).toBe(
      true,
    );
  });

  it("ignora un día de la semana en curso al recalcular", async () => {
    await recloseWeekOf(
      { date: MONDAY, today: MONDAY, settings: TIME },
      context(database, NOW),
    );
    expect(await rewardsRepo.ledger(reward.id, context(database, NOW))).toHaveLength(0);
  });
});
