import { uuidv7 } from "@/domain/ids";
import type { Subtask, Task, TaskPriority } from "@/domain/schemas";
import {
  complete as completeTask,
  discard as discardTask,
  postpone as postponeTask,
  reopen as reopenTask,
  start as startTask,
  toggleSubtask as toggleSubtaskPure,
} from "@/domain/tasks";
import type { LogicalDate } from "@/domain/time";

import { all, create, get, nextOrder, patch, type RepoContext, restore, softDelete, write } from "./base";

export type TaskDraft = {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  categoryId?: string | null;
  scheduledDate?: LogicalDate | null;
  startTime?: string | null;
  estimateMin?: number | null;
  dueDate?: LogicalDate | null;
  dueTime?: string | null;
  subtasks?: Subtask[];
  remindAt?: number | null;
  id?: string;
  order?: number;
};

export async function list(context?: RepoContext): Promise<Task[]> {
  return all<Task>("tasks", context);
}

export function find(id: string, context?: RepoContext): Promise<Task | null> {
  return get<Task>("tasks", id, context);
}

export async function add(draft: TaskDraft, context?: RepoContext): Promise<Task> {
  const existing = await list(context);
  return create<Task>(
    "tasks",
    {
      id: draft.id,
      title: draft.title,
      description: draft.description ?? null,
      status: "pending",
      priority: draft.priority ?? "low",
      categoryId: draft.categoryId ?? null,
      scheduledDate: draft.scheduledDate ?? null,
      startTime: draft.startTime ?? null,
      estimateMin: draft.estimateMin ?? null,
      dueDate: draft.dueDate ?? null,
      dueTime: draft.dueTime ?? null,
      subtasks: draft.subtasks ?? [],
      remindAt: draft.remindAt ?? null,
      completedAt: null,
      order: draft.order ?? nextOrder(existing),
    },
    context,
  );
}

export function update(
  id: string,
  changes: Partial<Omit<Task, "id" | "createdAt" | "updatedAt" | "deletedAt">>,
  context?: RepoContext,
): Promise<Task | null> {
  return patch<Task>("tasks", id, changes, context);
}

export function remove(id: string, context?: RepoContext): Promise<Task | null> {
  return softDelete<Task>("tasks", id, context);
}

export function undoRemove(id: string, context?: RepoContext): Promise<Task | null> {
  return restore<Task>("tasks", id, context);
}

/* Acciones: el cálculo es del dominio, el repo solo persiste el resultado. */

async function apply(
  id: string,
  transform: (task: Task, now: number) => Task,
  context?: RepoContext,
): Promise<Task | null> {
  const task = await find(id, context);
  if (!task) return null;
  const now = context?.now ?? Date.now();
  return write<Task>("tasks", transform(task, now), { ...context, now });
}

export function complete(id: string, context?: RepoContext): Promise<Task | null> {
  return apply(id, (task, now) => completeTask(task, now), context);
}

export function reopen(id: string, context?: RepoContext): Promise<Task | null> {
  return apply(id, (task, now) => reopenTask(task, now), context);
}

export function discard(id: string, context?: RepoContext): Promise<Task | null> {
  return apply(id, (task, now) => discardTask(task, now), context);
}

export function start(id: string, context?: RepoContext): Promise<Task | null> {
  return apply(id, (task, now) => startTask(task, now), context);
}

export type PostponeResult = { task: Task; warning: string | null } | null;

/** Posponer al día siguiente; avisa si queda después del plazo (SPEC §13.12). */
export async function postpone(
  id: string,
  today: LogicalDate,
  context?: RepoContext,
): Promise<PostponeResult> {
  const task = await find(id, context);
  if (!task) return null;
  const now = context?.now ?? Date.now();
  const result = postponeTask(task, today, now);
  const saved = await write<Task>("tasks", result.task, { ...context, now });
  return { task: saved, warning: result.warning };
}

export function toggleSubtask(
  id: string,
  subtaskId: string,
  context?: RepoContext,
): Promise<Task | null> {
  return apply(id, (task, now) => toggleSubtaskPure(task, subtaskId, now), context);
}

export async function addSubtask(
  id: string,
  title: string,
  context?: RepoContext,
): Promise<Task | null> {
  const task = await find(id, context);
  if (!task) return null;
  const now = context?.now ?? Date.now();
  const subtask: Subtask = {
    id: uuidv7(now),
    title,
    done: false,
    order: nextOrder(task.subtasks),
  };
  return write<Task>("tasks", { ...task, subtasks: [...task.subtasks, subtask] }, { ...context, now });
}

export async function removeSubtask(
  id: string,
  subtaskId: string,
  context?: RepoContext,
): Promise<Task | null> {
  const task = await find(id, context);
  if (!task) return null;
  return write<Task>(
    "tasks",
    { ...task, subtasks: task.subtasks.filter((subtask) => subtask.id !== subtaskId) },
    context,
  );
}

export async function reorder(ids: readonly string[], context?: RepoContext): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await patch<Task>("tasks", id, { order: index }, context);
  }
}
