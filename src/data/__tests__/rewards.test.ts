import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { grantId } from "@/domain/ids";
import { asLogicalDate } from "@/domain/time";

import type { FluxDatabase } from "../db";
import { pending } from "../outbox";
import { habitsRepo, logsRepo, rewardsRepo } from "../repos";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const d = asLogicalDate;
const TODAY = d("2026-12-02");
const TIME = { timezone: TZ, dayStartHour: 4 };

let database: FluxDatabase;

beforeEach(() => {
  database = freshDatabase();
});

afterEach(async () => {
  await closeDatabase(database);
});

async function setup() {
  const ctx = context(database, T0);
  const habit = await habitsRepo.add(
    {
      id: "h-fumar",
      name: "Fumar",
      emoji: "✖",
      polarity: "quit",
      schedule: { type: "daily" },
      measure: { kind: "count", target: 0, unit: "cigarrillos" },
      difficulty: 3,
      effectiveFrom: d("2026-11-01"),
    },
    ctx,
  );
  const reward = await rewardsRepo.add(
    {
      id: "rew-cig",
      name: "Cigarrillo",
      emoji: "✖",
      unitLabel: "cigarrillo",
      linkedHabitId: habit.id,
      tiers: [
        { minWeekPercent: 70, units: 1 },
        { minWeekPercent: 90, units: 2 },
      ],
      maxStock: 6,
      initialUnits: 2,
    },
    ctx,
  );
  return { ctx, habit, reward };
}

describe("saldo inicial", () => {
  it("se anota como ajuste con nota", async () => {
    const { ctx, reward } = await setup();
    const entries = await rewardsRepo.ledger(reward.id, ctx);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "adjust", units: 2, note: "Saldo inicial" });
    expect(await rewardsRepo.balance(reward, ctx)).toBe(2);
  });
});

describe("cubrir una caída con la reserva (SPEC §6.2)", () => {
  it("crea el registro y el uso en la misma transacción", async () => {
    const { habit, reward } = await setup();
    const ctx = context(database, T0 + 1000);

    const result = await logsRepo.registerFall(
      { habit, date: TODAY, units: 1, reward, useReserve: true },
      TODAY,
      ctx,
    );

    expect(result.covered).toBe(1);
    expect(result.log.coveredUnits).toBe(1);
    expect(result.redeem).toMatchObject({ kind: "redeem", units: 1, habitLogId: result.log.id });
    expect(await rewardsRepo.balance(reward, ctx)).toBe(1);

    const queued = await pending(database);
    const tables = queued.map((entry) => entry.table);
    expect(tables).toContain("habit_logs");
    expect(tables).toContain("reward_ledger");
  });

  it("cubre como mucho lo que hay en la reserva", async () => {
    const { habit, reward } = await setup();
    const ctx = context(database, T0 + 1000);

    const result = await logsRepo.registerFall(
      { habit, date: TODAY, units: 5, reward, useReserve: true },
      TODAY,
      ctx,
    );

    expect(result.covered).toBe(2);
    expect(result.log.value).toBe(5);
    expect(await rewardsRepo.balance(reward, ctx)).toBe(0);
  });

  it("sin usar la reserva, la caída queda sin cubrir", async () => {
    const { habit, reward } = await setup();
    const ctx = context(database, T0 + 1000);
    const result = await logsRepo.registerFall({ habit, date: TODAY, units: 2 }, TODAY, ctx);
    expect(result.covered).toBe(0);
    expect(result.redeem).toBeNull();
    expect(await rewardsRepo.balance(reward, ctx)).toBe(2);
  });

  it("borrar la caída borra su uso y devuelve el saldo (SPEC §6.2)", async () => {
    const { habit, reward } = await setup();
    const result = await logsRepo.registerFall(
      { habit, date: TODAY, units: 1, reward, useReserve: true },
      TODAY,
      context(database, T0 + 1000),
    );
    expect(await rewardsRepo.balance(reward, context(database, T0 + 1000))).toBe(1);

    await logsRepo.remove(result.log.id, context(database, T0 + 2000));

    expect(await rewardsRepo.balance(reward, context(database, T0 + 2000))).toBe(2);
    expect(await logsRepo.forHabitOn(habit.id, TODAY, context(database, T0))).toHaveLength(0);
    const entry = await database.reward_ledger.get(result.redeem!.id);
    expect(entry?.deletedAt).toBe(T0 + 2000);
  });

  it("no se puede registrar una caída en el futuro", async () => {
    const { habit } = await setup();
    await expect(
      logsRepo.registerFall({ habit, date: d("2026-12-10"), units: 1 }, TODAY, context(database, T0)),
    ).rejects.toThrow(logsRepo.FutureDateError);
  });
});

describe("cierre semanal (SPEC §6.2)", () => {
  it("es idempotente: repetirlo no duplica el grant", async () => {
    const { reward } = await setup();

    const first = await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W48", weekPercent: 92, settings: TIME },
      context(database, T0 + 1000),
    );
    const second = await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W48", weekPercent: 92, settings: TIME },
      context(database, T0 + 2000),
    );

    expect(first.grants[0]!.entry.id).toBe(grantId(reward.id, "2026-W48"));
    expect(second.grants[0]!.entry.id).toBe(first.grants[0]!.entry.id);
    const grants = (await rewardsRepo.ledger(reward.id, context(database, T0))).filter(
      (entry) => entry.kind === "grant",
    );
    expect(grants).toHaveLength(1);
    expect(await rewardsRepo.balance(reward, context(database, T0))).toBe(4);
  });

  it("recalcular una semana editada sustituye las unidades", async () => {
    const { reward } = await setup();
    await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W48", weekPercent: 92, settings: TIME },
      context(database, T0 + 1000),
    );
    await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W48", weekPercent: 60, settings: TIME },
      context(database, T0 + 2000),
    );

    const grant = await database.reward_ledger.get(grantId(reward.id, "2026-W48"));
    expect(grant).toMatchObject({ units: 0 });
    expect(await rewardsRepo.balance(reward, context(database, T0))).toBe(2);
  });

  it("el tope de reserva recorta el grant e informa de lo perdido", async () => {
    const { reward } = await setup();
    // Saldo inicial 2 + ajuste 3 = 5; el cierre de la W49 ocurre después.
    await rewardsRepo.adjust(reward, 3, "ajuste", context(database, T0 + 500));

    const result = await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W49", weekPercent: 95, settings: TIME },
      context(database, T0 + 1000),
    );

    expect(result.grants[0]!.entry.units).toBe(2);
    expect(result.grants[0]!.lost).toBe(1); // 5 + 2 > tope 6
    expect(result.grants[0]!.balance).toBe(6);
    expect(await rewardsRepo.balance(reward, context(database, T0))).toBe(6);
  });

  it("con la reserva ya por encima del tope, el grant se pierde entero", async () => {
    const { reward } = await setup();
    await rewardsRepo.adjust(reward, 5, "ajuste", context(database, T0 + 500)); // saldo 7

    const result = await rewardsRepo.applyWeeklyClose(
      { weekId: "2026-W49", weekPercent: 95, settings: TIME },
      context(database, T0 + 1000),
    );

    expect(result.grants[0]!.lost).toBe(2);
    expect(result.grants[0]!.balance).toBe(7); // el ajuste manual no se recorta
  });

  it("usar manualmente descuenta del saldo", async () => {
    const { reward, ctx } = await setup();
    await rewardsRepo.redeem(reward, 1, context(database, T0 + 1000), "Pizza");
    expect(await rewardsRepo.balance(reward, ctx)).toBe(1);
  });
});
