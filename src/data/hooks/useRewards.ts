import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState } from "react";

import { nextTier, replayLedger, type LedgerReplay } from "@/domain/rewards";
import type { Reward, RewardLedgerEntry } from "@/domain/schemas";
import type { LogicalDate, TimeSettings } from "@/domain/time";

import { db } from "../db";
import { META_KEYS } from "../meta";
import {
  acknowledgeCloseSummary,
  runWeeklyClose,
  type WeeklyCloseSummary,
} from "../weeklyClose";

async function liveRewards(): Promise<Reward[]> {
  const rewards = await db().rewards.toArray();
  return rewards.filter((reward) => reward.deletedAt === null);
}

async function liveLedger(rewardId?: string): Promise<RewardLedgerEntry[]> {
  const entries = rewardId
    ? await db().reward_ledger.where("rewardId").equals(rewardId).toArray()
    : await db().reward_ledger.toArray();
  return entries.filter((entry) => entry.deletedAt === null);
}

export function useRewards(): Reward[] | undefined {
  return useLiveQuery(liveRewards, []);
}

export type RewardState = {
  reward: Reward;
  balance: number;
  replay: LedgerReplay;
};

/** Saldo de cada recompensa, siempre recalculado desde el ledger (SPEC §6.2). */
export function useRewardStates(): RewardState[] | undefined {
  return useLiveQuery(async () => {
    const rewards = await liveRewards();
    const entries = await liveLedger();
    return rewards.map((reward) => {
      const replay = replayLedger(reward.id, entries, { maxStock: reward.maxStock });
      return { reward, balance: replay.balance, replay };
    });
  }, []);
}

export function useRewardBalance(rewardId: string | null): number | undefined {
  return useLiveQuery(async () => {
    if (!rewardId) return undefined;
    const reward = await db().rewards.get(rewardId);
    if (!reward || reward.deletedAt !== null) return undefined;
    return replayLedger(rewardId, await liveLedger(rewardId), { maxStock: reward.maxStock }).balance;
  }, [rewardId]);
}

/** Saldo de la recompensa vinculada a un hábito malo (chip de reserva en Hoy). */
export function useReserveForHabit(
  habitId: string | null,
): { reward: Reward; balance: number } | null | undefined {
  return useLiveQuery(async () => {
    if (!habitId) return null;
    const rewards = await liveRewards();
    const reward = rewards.find((candidate) => candidate.linkedHabitId === habitId);
    if (!reward) return null;
    const balance = replayLedger(reward.id, await liveLedger(reward.id), {
      maxStock: reward.maxStock,
    }).balance;
    return { reward, balance };
  }, [habitId]);
}

export function useLedger(rewardId: string | null): RewardLedgerEntry[] | undefined {
  return useLiveQuery(async () => {
    const entries = await liveLedger(rewardId ?? undefined);
    return [...entries].sort((a, b) => b.occurredAt - a.occurredAt);
  }, [rewardId]);
}

/** Cuánto falta para el siguiente tier de cada recompensa (SPEC §6.2). */
export function useNextTiers(weekPercent: number | null | undefined) {
  const rewards = useRewards();
  if (rewards === undefined || weekPercent === undefined) return undefined;
  return rewards
    .filter((reward) => reward.active)
    .map((reward) => ({ reward, next: nextTier(reward.tiers, weekPercent) }));
}

/**
 * Cierra las semanas pendientes al abrir la app y al cruzar el lunes lógico, y
 * devuelve el resumen que todavía no se ha mostrado (SPEC §6.2).
 */
export function useWeeklyClose(
  today: LogicalDate | null,
  settings: TimeSettings | null,
): { summary: WeeklyCloseSummary[]; dismiss: () => void } {
  const [error, setError] = useState<unknown>(null);
  // Los campos sueltos evitan reejecutar el cierre por un objeto nuevo con los
  // mismos valores.
  const timezone = settings?.timezone ?? null;
  const dayStartHour = settings?.dayStartHour ?? null;

  useEffect(() => {
    if (!today || timezone === null || dayStartHour === null) return;
    void runWeeklyClose({ today, settings: { timezone, dayStartHour } }).catch(
      (cause: unknown) => {
        console.error("[flux] no se pudo cerrar la semana", cause);
        setError(cause);
      },
    );
  }, [today, timezone, dayStartHour]);

  const stored = useLiveQuery(async () => {
    const row = await db().meta.get(META_KEYS.pendingCloseSummary);
    return (row?.value as WeeklyCloseSummary[] | undefined) ?? [];
  }, []);

  const dismiss = useCallback(() => {
    void acknowledgeCloseSummary();
  }, []);

  return { summary: error ? [] : (stored ?? []), dismiss };
}
