import type { Block, Routine, Tone } from "@/domain/schemas";

import { all, byOrder, create, nextOrder, patch, type RepoContext, restore, softDelete } from "./base";

export async function list(context?: RepoContext): Promise<Routine[]> {
  return byOrder(await all<Routine>("routines", context));
}

export async function add(
  draft: {
    name: string;
    emoji: string;
    block: Block;
    tone: Tone;
    startTime?: string | null;
    id?: string;
    order?: number;
  },
  context?: RepoContext,
): Promise<Routine> {
  const existing = await all<Routine>("routines", context);
  return create<Routine>(
    "routines",
    { ...draft, startTime: draft.startTime ?? null, order: draft.order ?? nextOrder(existing) },
    context,
  );
}

export function update(
  id: string,
  changes: Partial<Pick<Routine, "name" | "emoji" | "block" | "tone" | "startTime" | "order">>,
  context?: RepoContext,
): Promise<Routine | null> {
  return patch<Routine>("routines", id, changes, context);
}

export function remove(id: string, context?: RepoContext): Promise<Routine | null> {
  return softDelete<Routine>("routines", id, context);
}

export function undoRemove(id: string, context?: RepoContext): Promise<Routine | null> {
  return restore<Routine>("routines", id, context);
}

export async function reorder(ids: readonly string[], context?: RepoContext): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await patch<Routine>("routines", id, { order: index }, context);
  }
}
