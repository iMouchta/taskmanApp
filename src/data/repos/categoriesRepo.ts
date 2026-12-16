import type { Category, Tone } from "@/domain/schemas";

import { all, byOrder, create, nextOrder, patch, type RepoContext, restore, softDelete } from "./base";

export async function list(context?: RepoContext): Promise<Category[]> {
  return byOrder(await all<Category>("categories", context));
}

export async function add(
  draft: { name: string; emoji: string; tone: Tone; id?: string; order?: number },
  context?: RepoContext,
): Promise<Category> {
  const existing = await all<Category>("categories", context);
  return create<Category>(
    "categories",
    { ...draft, order: draft.order ?? nextOrder(existing) },
    context,
  );
}

export function update(
  id: string,
  changes: Partial<Pick<Category, "name" | "emoji" | "tone" | "order">>,
  context?: RepoContext,
): Promise<Category | null> {
  return patch<Category>("categories", id, changes, context);
}

export function remove(id: string, context?: RepoContext): Promise<Category | null> {
  return softDelete<Category>("categories", id, context);
}

export function undoRemove(id: string, context?: RepoContext): Promise<Category | null> {
  return restore<Category>("categories", id, context);
}

/** Reordena según la lista de ids recibida (arrastrar y soltar). */
export async function reorder(ids: readonly string[], context?: RepoContext): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await patch<Category>("categories", id, { order: index }, context);
  }
}
