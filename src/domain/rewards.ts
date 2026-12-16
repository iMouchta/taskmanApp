/**
 * Recompensas semanales — SPEC §6.
 *
 * Sin tienda ni precios: cada semana cumplida otorga unidades que se acumulan
 * con un tope. El saldo siempre se obtiene repasando el ledger completo, así que
 * editar el pasado se refleja sin tocar nada más.
 */
import { grantId } from "./ids";
import type { Reward, RewardLedgerEntry, RewardTier } from "./schemas";
import {
  addDays,
  startOfLogicalDay,
  startOfWeek,
  weekId as weekIdOf,
  weekRange,
  type LogicalDate,
  type TimeSettings,
} from "./time";

/** Unidades que corresponden a un porcentaje semanal: el tier más alto alcanzado. */
export function unitsForPercent(tiers: RewardTier[], weekPercent: number | null): number {
  if (weekPercent === null) return 0;
  let units = 0;
  for (const tier of tiers) {
    if (weekPercent >= tier.minWeekPercent && tier.units > units) units = tier.units;
  }
  return units;
}

/** Tiers ordenados de menor a mayor exigencia. */
export function sortedTiers(tiers: RewardTier[]): RewardTier[] {
  return [...tiers].sort((a, b) => a.minWeekPercent - b.minWeekPercent);
}

/** Siguiente tier que falta alcanzar, con cuánto falta. */
export function nextTier(
  tiers: RewardTier[],
  weekPercent: number | null,
): { tier: RewardTier; missingPercent: number } | null {
  const percent = weekPercent ?? 0;
  for (const tier of sortedTiers(tiers)) {
    if (percent < tier.minWeekPercent) {
      return { tier, missingPercent: tier.minWeekPercent - percent };
    }
  }
  return null;
}

/**
 * Grant de una semana, con id determinista (SPEC §6.2). Cliente y servidor
 * pueden cerrar la misma semana sin duplicar: el upsert cae sobre el mismo id.
 */
export function buildGrant(params: {
  reward: Reward;
  weekId: string;
  weekPercent: number | null;
  now: number;
  settings: TimeSettings;
  existing?: RewardLedgerEntry | null;
}): RewardLedgerEntry {
  const { reward, weekId, weekPercent, now, existing } = params;
  const units = unitsForPercent(reward.tiers, weekPercent);
  const id = grantId(reward.id, weekId);
  const occurredAt = occurredAtForWeek(weekId, params.settings);

  return {
    id,
    rewardId: reward.id,
    kind: "grant",
    units,
    weekId,
    habitLogId: null,
    occurredAt,
    note: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
}

/**
 * Instante con el que se ordena un grant: el cierre de la semana que premia
 * (el lunes siguiente a su hora de corte). Así los grants quedan siempre antes
 * de los usos de la semana nueva y después de los de la anterior.
 */
function occurredAtForWeek(weekId: string, settings: TimeSettings): number {
  const { start } = weekRange(weekId);
  return startOfLogicalDay(addDays(start, 7), settings);
}

/* -------------------------------------------------------------------------- */
/* Saldo de la reserva                                                         */
/* -------------------------------------------------------------------------- */

export type LedgerStep = {
  entry: RewardLedgerEntry;
  /** Saldo después de aplicar la entrada. */
  balance: number;
  /** Unidades perdidas por el tope en esta entrada. */
  lost: number;
};

export type LedgerReplay = {
  rewardId: string;
  balance: number;
  /** Total de unidades perdidas por tope. */
  lost: number;
  granted: number;
  redeemed: number;
  steps: LedgerStep[];
};

/**
 * Repasa el ledger en orden cronológico aplicando el tope en cada grant
 * (SPEC §6.2). Las unidades que exceden el tope se pierden y se informan.
 *
 * El saldo puede quedar negativo (si se usó lo que luego dejó de corresponder):
 * se muestra tal cual, sin ocultarlo.
 */
export function replayLedger(
  rewardId: string,
  entries: RewardLedgerEntry[],
  options: { maxStock: number | null },
): LedgerReplay {
  const live = entries
    .filter((entry) => entry.rewardId === rewardId && entry.deletedAt === null)
    .sort(compareEntries);

  let balance = 0;
  let lost = 0;
  let granted = 0;
  let redeemed = 0;
  const steps: LedgerStep[] = [];

  for (const entry of live) {
    let stepLost = 0;
    if (entry.kind === "grant") {
      granted += entry.units;
      const before = balance;
      balance += entry.units;
      if (options.maxStock !== null && balance > options.maxStock) {
        // Si la reserva ya estaba por encima del tope (por un ajuste manual),
        // el grant no la baja: simplemente se pierde entero.
        const ceiling = Math.max(options.maxStock, before);
        stepLost = balance - ceiling;
        balance = ceiling;
        lost += stepLost;
      }
    } else if (entry.kind === "redeem") {
      redeemed += entry.units;
      balance -= entry.units;
    } else {
      // Los ajustes son intención explícita (saldo inicial o corrección):
      // el tope solo recorta lo que otorga el cierre semanal (SPEC §6.2).
      balance += entry.units;
    }
    steps.push({ entry, balance, lost: stepLost });
  }

  return { rewardId, balance, lost, granted, redeemed, steps };
}

function compareEntries(a: RewardLedgerEntry, b: RewardLedgerEntry): number {
  if (a.occurredAt !== b.occurredAt) return a.occurredAt - b.occurredAt;
  // A igualdad de instante, primero los grants (dan saldo antes de gastarlo).
  const rank = (kind: RewardLedgerEntry["kind"]) =>
    kind === "grant" ? 0 : kind === "adjust" ? 1 : 2;
  if (rank(a.kind) !== rank(b.kind)) return rank(a.kind) - rank(b.kind);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Saldo actual de una recompensa. */
export function rewardBalance(reward: Reward, entries: RewardLedgerEntry[]): number {
  return replayLedger(reward.id, entries, { maxStock: reward.maxStock }).balance;
}

/* -------------------------------------------------------------------------- */
/* Uso de la reserva                                                           */
/* -------------------------------------------------------------------------- */

/** Cuántas unidades de una caída puede cubrir la reserva. */
export function coverableUnits(balance: number, fallUnits: number): number {
  return Math.max(0, Math.min(balance, fallUnits));
}

/** Entrada de uso vinculada a una caída. */
export function buildRedeem(params: {
  reward: Reward;
  units: number;
  habitLogId: string | null;
  id: string;
  now: number;
  occurredAt?: number;
  note?: string | null;
}): RewardLedgerEntry {
  return {
    id: params.id,
    rewardId: params.reward.id,
    kind: "redeem",
    units: params.units,
    weekId: null,
    habitLogId: params.habitLogId,
    occurredAt: params.occurredAt ?? params.now,
    note: params.note ?? null,
    createdAt: params.now,
    updatedAt: params.now,
    deletedAt: null,
  };
}

/** Ajuste manual (saldo inicial o corrección). */
export function buildAdjust(params: {
  reward: Reward;
  units: number;
  id: string;
  now: number;
  note: string;
}): RewardLedgerEntry {
  return {
    id: params.id,
    rewardId: params.reward.id,
    kind: "adjust",
    units: params.units,
    weekId: null,
    habitLogId: null,
    occurredAt: params.now,
    note: params.note,
    createdAt: params.now,
    updatedAt: params.now,
    deletedAt: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Cierre semanal                                                              */
/* -------------------------------------------------------------------------- */

export type WeeklyCloseResult = {
  weekId: string;
  grants: Array<{
    reward: Reward;
    entry: RewardLedgerEntry;
    previousUnits: number | null;
    lost: number;
    balance: number;
  }>;
};

/**
 * Calcula (sin escribir) el cierre de una semana para todas las recompensas
 * activas. Es idempotente: ejecutarlo dos veces produce el mismo grant.
 */
export function closeWeek(params: {
  weekId: string;
  weekPercent: number | null;
  rewards: Reward[];
  ledger: RewardLedgerEntry[];
  now: number;
  settings: TimeSettings;
}): WeeklyCloseResult {
  const grants: WeeklyCloseResult["grants"] = [];

  for (const reward of params.rewards) {
    if (!reward.active || reward.deletedAt !== null) continue;
    const id = grantId(reward.id, params.weekId);
    const existing = params.ledger.find((entry) => entry.id === id) ?? null;
    const entry = buildGrant({
      reward,
      weekId: params.weekId,
      weekPercent: params.weekPercent,
      now: params.now,
      settings: params.settings,
      existing,
    });

    const nextLedger = [...params.ledger.filter((e) => e.id !== id), entry];
    const replay = replayLedger(reward.id, nextLedger, { maxStock: reward.maxStock });
    const step = replay.steps.find((s) => s.entry.id === id);

    grants.push({
      reward,
      entry,
      previousUnits: existing ? existing.units : null,
      lost: step?.lost ?? 0,
      balance: replay.balance,
    });
  }

  return { weekId: params.weekId, grants };
}

/** ¿Hay que cerrar la semana? Compara la semana del último cierre con la actual. */
export function weeksPendingClose(
  lastClosedWeekId: string | null,
  todayDate: LogicalDate,
  firstWeekId: string,
): string[] {
  const currentWeek = weekIdOf(todayDate);
  const pending: string[] = [];

  let cursor = lastClosedWeekId
    ? addDays(weekRange(lastClosedWeekId).start, 7)
    : weekRange(firstWeekId).start;

  // Solo se cierran semanas ya terminadas.
  while (weekIdOf(cursor) !== currentWeek && cursor <= todayDate) {
    pending.push(weekIdOf(cursor));
    cursor = addDays(cursor, 7);
  }
  return pending;
}

/** Semana anterior a la de hoy, que es la que se evalúa al cruzar el lunes. */
export function weekToClose(todayDate: LogicalDate): string {
  return weekIdOf(addDays(startOfWeek(todayDate), -7));
}
