import { describe, expect, it } from "vitest";

import { grantId } from "../ids";
import {
  buildAdjust,
  buildGrant,
  buildRedeem,
  closeWeek,
  coverableUnits,
  nextTier,
  replayLedger,
  rewardBalance,
  unitsForPercent,
  weekToClose,
  weeksPendingClose,
} from "../rewards";
import type { RewardLedgerEntry } from "../schemas";
import { d, reward, TIME, T0 } from "./fixtures";

const CIGARRILLO = reward({ id: "r-cig" });

describe("tiers", () => {
  it("unitsForPercent toma el tier más alto alcanzado", () => {
    const tiers = CIGARRILLO.tiers;
    expect(unitsForPercent(tiers, null)).toBe(0);
    expect(unitsForPercent(tiers, 0)).toBe(0);
    expect(unitsForPercent(tiers, 69.9)).toBe(0);
    expect(unitsForPercent(tiers, 70)).toBe(1);
    expect(unitsForPercent(tiers, 89.9)).toBe(1);
    expect(unitsForPercent(tiers, 90)).toBe(2);
    expect(unitsForPercent(tiers, 100)).toBe(2);
  });

  it("SPEC §6.4.5 — una semana a 64,9 % no da nada", () => {
    expect(unitsForPercent(CIGARRILLO.tiers, 64.8649)).toBe(0);
  });

  it("nextTier dice cuánto falta", () => {
    expect(nextTier(CIGARRILLO.tiers, 64.9)).toEqual({
      tier: { minWeekPercent: 70, units: 1 },
      missingPercent: expect.closeTo(5.1, 5),
    });
    expect(nextTier(CIGARRILLO.tiers, 95)).toBeNull();
  });
});

describe("grants deterministas (SPEC §6.2)", () => {
  it("el id depende solo de recompensa y semana", () => {
    const first = buildGrant({
      reward: CIGARRILLO,
      weekId: "2026-W49",
      weekPercent: 92,
      now: T0,
      settings: TIME,
    });
    const second = buildGrant({
      reward: CIGARRILLO,
      weekId: "2026-W49",
      weekPercent: 92,
      now: T0 + 10_000,
      settings: TIME,
      existing: first,
    });
    expect(first.id).toBe(grantId("r-cig", "2026-W49"));
    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.occurredAt).toBe(first.occurredAt);
  });

  it("SPEC §6.4.4 — cerrar la misma semana dos veces deja un solo grant", () => {
    const firstPass = closeWeek({
      weekId: "2026-W49",
      weekPercent: 92,
      rewards: [CIGARRILLO],
      ledger: [],
      now: T0,
      settings: TIME,
    });
    const ledger = firstPass.grants.map((g) => g.entry);
    const secondPass = closeWeek({
      weekId: "2026-W49",
      weekPercent: 92,
      rewards: [CIGARRILLO],
      ledger,
      now: T0 + 60_000,
      settings: TIME,
    });
    const merged = [
      ...ledger.filter((e) => e.id !== secondPass.grants[0]!.entry.id),
      secondPass.grants[0]!.entry,
    ];
    expect(merged).toHaveLength(1);
    expect(rewardBalance(CIGARRILLO, merged)).toBe(2);
  });

  it("weekToClose evalúa la semana anterior", () => {
    expect(weekToClose(d("2026-12-07"))).toBe("2026-W49"); // lunes W50
    expect(weekToClose(d("2026-12-06"))).toBe("2026-W48");
  });

  it("weeksPendingClose lista las semanas terminadas sin cerrar", () => {
    // Hoy es martes de W50; la última cerrada fue W47.
    expect(weeksPendingClose("2026-W47", d("2026-12-08"), "2026-W40")).toEqual([
      "2026-W48",
      "2026-W49",
    ]);
    // Sin cierres previos, desde la primera semana con datos.
    expect(weeksPendingClose(null, d("2026-12-08"), "2026-W48")).toEqual(["2026-W48", "2026-W49"]);
    // La semana en curso nunca se cierra.
    expect(weeksPendingClose("2026-W49", d("2026-12-08"), "2026-W40")).toEqual([]);
  });
});

describe("saldo de la reserva (SPEC §6.2 y §6.4)", () => {
  function grant(weekId: string, units: number): RewardLedgerEntry {
    return buildGrant({
      reward: CIGARRILLO,
      weekId,
      weekPercent: units === 2 ? 95 : units === 1 ? 75 : 10,
      now: T0,
      settings: TIME,
    });
  }

  it("SPEC §6.4.1 — 92 % → +2, se usa 1, 75 % → +1 ⇒ saldo 2", () => {
    const g49 = grant("2026-W49", 2);
    const redeem = buildRedeem({
      reward: CIGARRILLO,
      units: 1,
      habitLogId: "log-1",
      id: "redeem-1",
      now: g49.occurredAt + 86_400_000,
    });
    const g50 = grant("2026-W50", 1);
    const ledger = [g49, redeem, g50];

    expect(replayLedger("r-cig", [g49], { maxStock: 6 }).balance).toBe(2);
    expect(replayLedger("r-cig", [g49, redeem], { maxStock: 6 }).balance).toBe(1);
    expect(rewardBalance(CIGARRILLO, ledger)).toBe(2);
  });

  it("SPEC §6.4.2 — si la primera semana baja a 60 %, el saldo se recalcula a 0", () => {
    const g49 = grant("2026-W49", 2);
    const redeem = buildRedeem({
      reward: CIGARRILLO,
      units: 1,
      habitLogId: "log-1",
      id: "redeem-1",
      now: g49.occurredAt + 86_400_000,
    });
    const g50 = grant("2026-W50", 1);

    const recalculated = buildGrant({
      reward: CIGARRILLO,
      weekId: "2026-W49",
      weekPercent: 60,
      now: T0 + 1000,
      settings: TIME,
      existing: g49,
    });
    expect(recalculated.units).toBe(0);

    const ledger = [recalculated, redeem, g50];
    const replay = replayLedger("r-cig", ledger, { maxStock: 6 });
    // 0 − 1 + 1 = 0, pasando por saldo negativo sin ocultarlo.
    expect(replay.steps.map((s) => s.balance)).toEqual([0, -1, 0]);
    expect(replay.balance).toBe(0);
  });

  it("SPEC §6.4.3 — con saldo 5 y un grant de 2, el tope deja 6 y se pierde 1", () => {
    const inicial = buildAdjust({
      reward: CIGARRILLO,
      units: 5,
      id: "adjust-1",
      now: T0,
      note: "saldo inicial",
    });
    const g = grant("2026-W49", 2);
    const replay = replayLedger("r-cig", [inicial, g], { maxStock: 6 });
    expect(replay.balance).toBe(6);
    expect(replay.lost).toBe(1);
    expect(replay.steps[1]!.lost).toBe(1);
  });

  it("sin tope no se pierde nada", () => {
    const sinTope = reward({ id: "r-sin", maxStock: null });
    const entries = [
      buildAdjust({ reward: sinTope, units: 9, id: "a", now: T0, note: "inicial" }),
      buildGrant({ reward: sinTope, weekId: "2026-W49", weekPercent: 95, now: T0, settings: TIME }),
    ];
    const replay = replayLedger("r-sin", entries, { maxStock: null });
    expect(replay.balance).toBe(11);
    expect(replay.lost).toBe(0);
  });

  it("SPEC §13.8 — borrar la caída borra su uso y el saldo vuelve", () => {
    const g = grant("2026-W49", 2);
    const redeem = buildRedeem({
      reward: CIGARRILLO,
      units: 1,
      habitLogId: "log-1",
      id: "redeem-1",
      now: g.occurredAt + 1000,
    });
    expect(rewardBalance(CIGARRILLO, [g, redeem])).toBe(1);
    const borrado = { ...redeem, deletedAt: g.occurredAt + 2000 };
    expect(rewardBalance(CIGARRILLO, [g, borrado])).toBe(2);
  });

  it("ignora entradas de otras recompensas", () => {
    const otra = reward({ id: "r-pizza" });
    const ledger = [
      buildGrant({
        reward: CIGARRILLO,
        weekId: "2026-W49",
        weekPercent: 95,
        now: T0,
        settings: TIME,
      }),
      buildGrant({ reward: otra, weekId: "2026-W49", weekPercent: 95, now: T0, settings: TIME }),
    ];
    expect(rewardBalance(CIGARRILLO, ledger)).toBe(2);
    expect(replayLedger("r-pizza", ledger, { maxStock: 6 }).balance).toBe(2);
  });

  it("los grants de una semana entran antes que los usos posteriores", () => {
    const g49 = grant("2026-W49", 2);
    const g50 = grant("2026-W50", 1);
    // Un uso del mismo instante que el grant no debe adelantarse a él.
    const redeem = buildRedeem({
      reward: CIGARRILLO,
      units: 2,
      habitLogId: null,
      id: "redeem-x",
      now: g50.occurredAt,
    });
    const replay = replayLedger("r-cig", [redeem, g50, g49], { maxStock: 6 });
    expect(replay.steps.map((s) => s.entry.id)).toEqual([g49.id, g50.id, "redeem-x"]);
    expect(replay.balance).toBe(1);
  });
});

describe("uso de la reserva", () => {
  it("coverableUnits nunca pasa del saldo ni de la caída", () => {
    expect(coverableUnits(3, 1)).toBe(1);
    expect(coverableUnits(1, 3)).toBe(1);
    expect(coverableUnits(0, 2)).toBe(0);
    expect(coverableUnits(-2, 2)).toBe(0);
  });

  it("closeWeek informa unidades previas, pérdida y saldo", () => {
    const inicial = buildAdjust({
      reward: CIGARRILLO,
      units: 5,
      id: "adjust-1",
      now: T0,
      note: "saldo inicial",
    });
    const result = closeWeek({
      weekId: "2026-W49",
      weekPercent: 95,
      rewards: [CIGARRILLO],
      ledger: [inicial],
      now: T0,
      settings: TIME,
    });
    expect(result.grants).toHaveLength(1);
    expect(result.grants[0]).toMatchObject({ previousUnits: null, lost: 1, balance: 6 });
    expect(result.grants[0]!.entry.units).toBe(2);
  });

  it("closeWeek ignora recompensas inactivas o borradas", () => {
    const inactiva = reward({ id: "r-off", active: false });
    const borrada = reward({ id: "r-del", deletedAt: T0 });
    const result = closeWeek({
      weekId: "2026-W49",
      weekPercent: 95,
      rewards: [inactiva, borrada],
      ledger: [],
      now: T0,
      settings: TIME,
    });
    expect(result.grants).toHaveLength(0);
  });
});
