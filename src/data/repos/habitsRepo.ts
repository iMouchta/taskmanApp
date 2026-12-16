import { orderedVersions } from "@/domain/habits";
import type {
  Difficulty,
  Habit,
  HabitVersion,
  Measure,
  Polarity,
  Reminder,
  Schedule,
  Tone,
} from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";

import { all, byOrder, create, get, nextOrder, patch, type RepoContext, restore, softDelete } from "./base";

export type HabitDraft = {
  name: string;
  emoji: string;
  polarity: Polarity;
  schedule: Schedule;
  measure: Measure;
  difficulty: Difficulty;
  effectiveFrom: LogicalDate;
  categoryId?: string | null;
  routineId?: string | null;
  tone?: Tone;
  reminders?: Reminder[];
  id?: string;
  order?: number;
};

export async function list(context?: RepoContext): Promise<Habit[]> {
  return byOrder(await all<Habit>("habits", context));
}

export function find(id: string, context?: RepoContext): Promise<Habit | null> {
  return get<Habit>("habits", id, context);
}

export async function add(draft: HabitDraft, context?: RepoContext): Promise<Habit> {
  const existing = await all<Habit>("habits", context);
  const version: HabitVersion = {
    effectiveFrom: draft.effectiveFrom,
    schedule: draft.schedule,
    measure: draft.measure,
    difficulty: draft.difficulty,
  };

  return create<Habit>(
    "habits",
    {
      id: draft.id,
      name: draft.name,
      emoji: draft.emoji,
      polarity: draft.polarity,
      categoryId: draft.categoryId ?? null,
      routineId: draft.routineId ?? null,
      order: draft.order ?? nextOrder(existing),
      tone: draft.tone ?? "cyan",
      versions: [version],
      reminders: draft.reminders ?? [],
      archivedAt: null,
    },
    context,
  );
}

/** Nombre, emoji, rutina, tono y recordatorios no se versionan (SPEC §3.2). */
export function update(
  id: string,
  changes: Partial<Pick<Habit, "name" | "emoji" | "categoryId" | "routineId" | "tone" | "reminders" | "order">>,
  context?: RepoContext,
): Promise<Habit | null> {
  return patch<Habit>("habits", id, changes, context);
}

export type VersionChanges = Partial<Pick<HabitVersion, "schedule" | "measure" | "difficulty">>;

/**
 * Cambiar frecuencia, medida o dificultad crea una versión nueva desde `from`
 * (hoy por defecto). El historial anterior conserva su versión (SPEC §3.2).
 */
export async function changeRules(
  id: string,
  changes: VersionChanges,
  from: LogicalDate,
  context?: RepoContext,
): Promise<Habit | null> {
  const habit = await find(id, context);
  if (!habit) return null;

  const versions = orderedVersions(habit);
  const current = versions.findLast((version) => version.effectiveFrom <= from) ?? versions[0]!;
  const next: HabitVersion = { ...current, ...changes, effectiveFrom: from };
  const kept = versions.filter((version) => version.effectiveFrom !== from);

  return patch<Habit>("habits", id, { versions: [...kept, next] }, context);
}

/**
 * "Aplicar también al pasado": una sola versión que sustituye a todas,
 * conservando la fecha de inicio del hábito (SPEC §3.2).
 */
export async function changeRulesForAllTime(
  id: string,
  changes: VersionChanges,
  context?: RepoContext,
): Promise<Habit | null> {
  const habit = await find(id, context);
  if (!habit) return null;

  const versions = orderedVersions(habit);
  const merged: HabitVersion = { ...versions.at(-1)!, ...changes, effectiveFrom: versions[0]!.effectiveFrom };
  return patch<Habit>("habits", id, { versions: [merged] }, context);
}

/** Mover la fecha de inicio del hábito (p. ej. "lo empecé el lunes pasado"). */
export async function moveStartDate(
  id: string,
  from: LogicalDate,
  context?: RepoContext,
): Promise<Habit | null> {
  const habit = await find(id, context);
  if (!habit) return null;
  const [first, ...rest] = orderedVersions(habit);
  return patch<Habit>("habits", id, { versions: [{ ...first!, effectiveFrom: from }, ...rest] }, context);
}

export function archive(id: string, context?: RepoContext): Promise<Habit | null> {
  const now = context?.now ?? Date.now();
  return patch<Habit>("habits", id, { archivedAt: now }, { ...context, now });
}

export function unarchive(id: string, context?: RepoContext): Promise<Habit | null> {
  return patch<Habit>("habits", id, { archivedAt: null }, context);
}

/** Borrado lógico: también desaparece del historial y de los puntajes. */
export function remove(id: string, context?: RepoContext): Promise<Habit | null> {
  return softDelete<Habit>("habits", id, context);
}

export function undoRemove(id: string, context?: RepoContext): Promise<Habit | null> {
  return restore<Habit>("habits", id, context);
}

export async function reorder(ids: readonly string[], context?: RepoContext): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await patch<Habit>("habits", id, { order: index }, context);
  }
}

export function setReminders(
  id: string,
  reminders: Reminder[],
  context?: RepoContext,
): Promise<Habit | null> {
  return patch<Habit>("habits", id, { reminders }, context);
}
