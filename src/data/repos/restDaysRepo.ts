import { monthId, monthRange, type LogicalDate } from "@/domain/time";
import type { RestDay } from "@/domain/schemas";

import { db as defaultDb } from "../db";
import { all, create, type RepoContext, softDelete } from "./base";

export async function list(context?: RepoContext): Promise<RestDay[]> {
  return all<RestDay>("rest_days", context);
}

export async function find(date: LogicalDate, context?: RepoContext): Promise<RestDay | null> {
  const database = context?.database ?? defaultDb();
  const rows = await database.rest_days.where("date").equals(date).toArray();
  return rows.find((row) => row.deletedAt === null) ?? null;
}

/** Días de descanso usados en el mes de esa fecha (el cupo es mensual). */
export async function usedInMonth(date: LogicalDate, context?: RepoContext): Promise<RestDay[]> {
  const { start, end } = monthRange(monthId(date));
  const database = context?.database ?? defaultDb();
  const rows = await database.rest_days.where("date").between(start, end, true, true).toArray();
  return rows.filter((row) => row.deletedAt === null);
}

export type RestDayResult =
  | { ok: true; restDay: RestDay }
  | { ok: false; reason: "already-rest" | "quota-exhausted" };

/**
 * Marca un día como descanso si queda cupo en el mes (SPEC §5.2).
 * Devuelve el motivo en vez de lanzar: la UI muestra un aviso, no un error.
 */
export async function mark(
  date: LogicalDate,
  quotaPerMonth: number,
  context?: RepoContext,
): Promise<RestDayResult> {
  if (await find(date, context)) return { ok: false, reason: "already-rest" };
  const used = await usedInMonth(date, context);
  if (used.length >= quotaPerMonth) return { ok: false, reason: "quota-exhausted" };
  const restDay = await create<RestDay>("rest_days", { date }, context);
  return { ok: true, restDay };
}

export async function unmark(date: LogicalDate, context?: RepoContext): Promise<RestDay | null> {
  const existing = await find(date, context);
  if (!existing) return null;
  return softDelete<RestDay>("rest_days", existing.id, context);
}

/** Alterna el descanso de un día; la UI siempre puede deshacer. */
export async function toggle(
  date: LogicalDate,
  quotaPerMonth: number,
  context?: RepoContext,
): Promise<RestDayResult | { ok: true; restDay: null }> {
  const existing = await find(date, context);
  if (existing) {
    await softDelete<RestDay>("rest_days", existing.id, context);
    return { ok: true, restDay: null };
  }
  return mark(date, quotaPerMonth, context);
}
