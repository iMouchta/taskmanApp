import { uuidv7 } from "@/domain/ids";
import {
  buildAdjust,
  buildRedeem,
  closeWeek,
  replayLedger,
  rewardBalance,
  type LedgerReplay,
  type WeeklyCloseResult,
} from "@/domain/rewards";
import type { Reward, RewardLedgerEntry, RewardTier } from "@/domain/schemas";
import type { TimeSettings } from "@/domain/time";

import { db as defaultDb } from "../db";
import { enqueue } from "../outbox";
import { all, create, get, patch, type RepoContext, restore, softDelete, write } from "./base";

/* -------------------------------------------------------------------------- */
/* Recompensas                                                                  */
/* -------------------------------------------------------------------------- */

export async function list(context?: RepoContext): Promise<Reward[]> {
  return all<Reward>("rewards", context);
}

export function find(id: string, context?: RepoContext): Promise<Reward | null> {
  return get<Reward>("rewards", id, context);
}

export type RewardDraft = {
  name: string;
  emoji: string;
  unitLabel: string;
  tiers: RewardTier[];
  linkedHabitId?: string | null;
  maxStock?: number | null;
  active?: boolean;
  /** Saldo inicial opcional: se anota como `adjust` (SPEC §6.2). */
  initialUnits?: number;
  id?: string;
};

export async function add(draft: RewardDraft, context?: RepoContext): Promise<Reward> {
  const reward = await create<Reward>(
    "rewards",
    {
      id: draft.id,
      name: draft.name,
      emoji: draft.emoji,
      unitLabel: draft.unitLabel,
      linkedHabitId: draft.linkedHabitId ?? null,
      tiers: draft.tiers,
      maxStock: draft.maxStock ?? null,
      active: draft.active ?? true,
    },
    context,
  );

  if (draft.initialUnits && draft.initialUnits !== 0) {
    await adjust(reward, draft.initialUnits, "Saldo inicial", context);
  }

  return reward;
}

export function update(
  id: string,
  changes: Partial<Pick<Reward, "name" | "emoji" | "unitLabel" | "linkedHabitId" | "tiers" | "maxStock" | "active">>,
  context?: RepoContext,
): Promise<Reward | null> {
  return patch<Reward>("rewards", id, changes, context);
}

export function remove(id: string, context?: RepoContext): Promise<Reward | null> {
  return softDelete<Reward>("rewards", id, context);
}

export function undoRemove(id: string, context?: RepoContext): Promise<Reward | null> {
  return restore<Reward>("rewards", id, context);
}

/* -------------------------------------------------------------------------- */
/* Ledger                                                                       */
/* -------------------------------------------------------------------------- */

export async function ledger(rewardId?: string, context?: RepoContext): Promise<RewardLedgerEntry[]> {
  const entries = await all<RewardLedgerEntry>("reward_ledger", context);
  return rewardId === undefined ? entries : entries.filter((entry) => entry.rewardId === rewardId);
}

export async function balance(reward: Reward, context?: RepoContext): Promise<number> {
  return rewardBalance(reward, await ledger(reward.id, context));
}

export async function replay(reward: Reward, context?: RepoContext): Promise<LedgerReplay> {
  return replayLedger(reward.id, await ledger(reward.id, context), { maxStock: reward.maxStock });
}

/** Uso manual, para recompensas sin hábito vinculado ("Pedir pizza"). */
export async function redeem(
  reward: Reward,
  units: number,
  context?: RepoContext,
  note?: string,
): Promise<RewardLedgerEntry> {
  const now = context?.now ?? Date.now();
  const entry = buildRedeem({
    reward,
    units,
    habitLogId: null,
    id: uuidv7(now),
    now,
    note: note ?? null,
  });
  return write<RewardLedgerEntry>("reward_ledger", entry, { ...context, now });
}

/** Ajuste manual con nota (saldo inicial o corrección). */
export async function adjust(
  reward: Reward,
  units: number,
  note: string,
  context?: RepoContext,
): Promise<RewardLedgerEntry> {
  const now = context?.now ?? Date.now();
  const entry = buildAdjust({ reward, units, id: uuidv7(now), now, note });
  return write<RewardLedgerEntry>("reward_ledger", entry, { ...context, now });
}

export async function removeEntry(
  id: string,
  context?: RepoContext,
): Promise<RewardLedgerEntry | null> {
  return softDelete<RewardLedgerEntry>("reward_ledger", id, context);
}

/* -------------------------------------------------------------------------- */
/* Cierre semanal                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Aplica el cierre de una semana. Es idempotente gracias al id determinista del
 * grant: repetirlo sobrescribe el mismo registro en vez de duplicarlo
 * (SPEC §6.2). Todas las escrituras van en una transacción.
 */
export async function applyWeeklyClose(
  params: {
    weekId: string;
    weekPercent: number | null;
    settings: TimeSettings;
  },
  context?: RepoContext,
): Promise<WeeklyCloseResult> {
  const database = context?.database ?? defaultDb();
  const now = context?.now ?? Date.now();

  const rewards = await list(context);
  const entries = await ledger(undefined, context);

  const result = closeWeek({
    weekId: params.weekId,
    weekPercent: params.weekPercent,
    rewards,
    ledger: entries,
    now,
    settings: params.settings,
  });

  await database.transaction("rw", database.reward_ledger, database.outbox, async () => {
    for (const grant of result.grants) {
      await database.reward_ledger.put(grant.entry);
      await enqueue(database, "reward_ledger", grant.entry, now);
    }
  });

  return result;
}
