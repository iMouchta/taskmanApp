import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { activeHabits } from "@/domain/habits";
import { dayScores } from "@/domain/scoring";
import { addDays, asLogicalDate, isLogicalDate } from "@/domain/time";

import type { FluxDatabase } from "../db";
import { financeRepo, habitsRepo, settingsRepo } from "../repos";
import { seedDevFixture, seedIfEmpty, SEED_HABITS } from "../seed";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const TODAY = asLogicalDate("2026-12-02");
const TIME = { timezone: TZ, dayStartHour: 4 };

let database: FluxDatabase;

beforeEach(() => {
  database = freshDatabase();
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("siembra inicial (SPEC §3.3 y §10)", () => {
  it("crea ajustes, categorías, rutinas y los cuatro hábitos semilla", async () => {
    const ctx = context(database, T0);
    const result = await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx);

    expect(result.seeded).toBe(true);
    expect(result.settings.timezone).toBe(TZ);
    expect(await database.categories.count()).toBe(5);
    expect(await database.routines.count()).toBe(3);
    expect(await database.finance_categories.count()).toBe(12);

    const habits = await habitsRepo.list(ctx);
    expect(habits.map((habit) => habit.name)).toEqual([
      "Leer",
      "Ejercitarme",
      "Pasear a mis perros",
      "Fumar",
    ]);
    expect(habits.every((habit) => isLogicalDate(habit.versions[0]!.effectiveFrom))).toBe(true);
  });

  it("es idempotente: llamarla de nuevo no duplica nada", async () => {
    const ctx = context(database, T0);
    await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx);
    const second = await seedIfEmpty({ timezone: TZ, startDate: TODAY }, context(database, T0 + 5000));

    expect(second.seeded).toBe(false);
    expect(await database.habits.count()).toBe(SEED_HABITS.length);
    expect(await database.categories.count()).toBe(5);
  });

  it("la recompensa semilla queda vinculada al hábito malo", async () => {
    const ctx = context(database, T0);
    await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx);
    const reward = await database.rewards.get("rew-cigarrillo");
    expect(reward).toMatchObject({ linkedHabitId: "hab-fumar", maxStock: 6 });
    expect(reward!.tiers).toEqual([
      { minWeekPercent: 70, units: 1 },
      { minWeekPercent: 90, units: 2 },
    ]);
  });

  it("se puede sembrar un subconjunto de hábitos (onboarding)", async () => {
    const ctx = context(database, T0);
    await seedIfEmpty({ timezone: TZ, startDate: TODAY, habitIds: ["hab-leer"] }, ctx);
    const habits = await habitsRepo.list(ctx);
    expect(habits.map((habit) => habit.id)).toEqual(["hab-leer"]);
    expect(await database.rewards.count()).toBe(0);
  });
});

describe("fixture de desarrollo", () => {
  it("genera 120 días de historia con fechas lógicas válidas", async () => {
    const ctx = context(database, T0);
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx)).settings;

    const result = await seedDevFixture({
      today: TODAY,
      settings,
      database,
      now: T0,
    });

    expect(result.days).toBe(120);
    expect(result.logs).toBeGreaterThan(100);

    const logs = await database.habit_logs.toArray();
    expect(logs.every((log) => isLogicalDate(log.date))).toBe(true);
    expect(logs.every((log) => log.date <= TODAY)).toBe(true);
    expect(logs.every((log) => log.date >= addDays(TODAY, -119))).toBe(true);
  });

  it("los hábitos existen desde el principio del historial", async () => {
    const ctx = context(database, T0);
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx)).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 30 });

    const habits = await habitsRepo.list(ctx);
    const start = addDays(TODAY, -29);
    expect(habits.every((habit) => habit.versions[0]!.effectiveFrom === start)).toBe(true);
    expect(activeHabits(habits, start, TIME)).toHaveLength(4);
  });

  it("la historia produce un heatmap con relieve, sin huecos ni 100 % constante", async () => {
    const ctx = context(database, T0);
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx)).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 60 });

    const habits = await habitsRepo.list(ctx);
    const logs = await database.habit_logs.toArray();
    const scores = dayScores(addDays(TODAY, -59), TODAY, {
      habits,
      logs,
      restDays: [],
      settings: TIME,
    });

    expect(scores).toHaveLength(60);
    const percents = scores.map((score) => score.percent);
    expect(percents.every((percent) => percent !== null)).toBe(true);
    expect(new Set(percents).size).toBeGreaterThan(5);
    expect(scores.some((score) => score.hasUncoveredFall)).toBe(true);
  });

  it("es determinista: el mismo seed da la misma historia", async () => {
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, context(database, T0)))
      .settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 40, seed: 7 });
    const first = (await database.habit_logs.toArray()).map((log) => `${log.habitId}:${log.date}:${log.value}`).sort();

    const other = freshDatabase();
    const otherSettings = (
      await seedIfEmpty({ timezone: TZ, startDate: TODAY }, context(other, T0))
    ).settings;
    await seedDevFixture({ today: TODAY, settings: otherSettings, database: other, now: T0, days: 40, seed: 7 });
    const second = (await other.habit_logs.toArray()).map((log) => `${log.habitId}:${log.date}:${log.value}`).sort();
    await closeDatabase(other);

    expect(second).toEqual(first);
  });

  it("deja cuentas y movimientos de finanzas coherentes", async () => {
    const ctx = context(database, T0);
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx)).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 60 });

    const balances = await financeRepo.accounts(ctx);
    expect(balances.map((account) => account.name)).toEqual(["Efectivo", "Banco"]);

    const transactions = await financeRepo.transactions(ctx);
    expect(transactions.length).toBeGreaterThan(10);
    expect(transactions.every((transaction) => Number.isInteger(transaction.amount))).toBe(true);
    expect(transactions.every((transaction) => transaction.amount > 0)).toBe(true);
    expect(transactions.some((transaction) => transaction.type === "transfer")).toBe(true);
  });

  it("las tareas del fixture caen en días lógicos alrededor de hoy", async () => {
    const ctx = context(database, T0);
    const settings = (await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx)).settings;
    await seedDevFixture({ today: TODAY, settings, database, now: T0, days: 30 });

    const tasks = await database.tasks.toArray();
    expect(tasks.length).toBeGreaterThan(5);
    expect(
      tasks.every(
        (task) => task.scheduledDate === null || isLogicalDate(task.scheduledDate),
      ),
    ).toBe(true);
    expect(tasks.some((task) => task.subtasks.length > 0)).toBe(true);
  });

  it("la siembra no deja el outbox vacío: todo lo creado se sincronizará", async () => {
    const ctx = context(database, T0);
    await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx);
    const queued = await database.outbox.toArray();
    expect(queued.length).toBeGreaterThan(20);
    expect(new Set(queued.map((entry) => entry.table))).toContain("habits");
  });
});

describe("ajustes por defecto", () => {
  it("vienen con el corte a las 4, cupo 4 y umbral 70 (SPEC §2 y §5.4)", async () => {
    const ctx = context(database, T0);
    const settings = await settingsRepo.ensure(TZ, ctx);
    expect(settings.dayStartHour).toBe(4);
    expect(settings.restDaysPerMonth).toBe(4);
    expect(settings.globalStreakThreshold).toBe(70);
    expect(settings.onboardingDoneAt).toBeNull();
  });
});
