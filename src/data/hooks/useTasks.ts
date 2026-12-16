import { useLiveQuery } from "dexie-react-hooks";

import type { Category, Task } from "@/domain/schemas";
import { taskViews, type TaskViews } from "@/domain/tasks";
import type { LogicalDate } from "@/domain/time";

import { db } from "../db";

async function liveTasks(): Promise<Task[]> {
  const tasks = await db().tasks.toArray();
  return tasks.filter((task) => task.deletedAt === null);
}

export function useTasks(): Task[] | undefined {
  return useLiveQuery(liveTasks, []);
}

export function useTask(id: string | null): Task | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const task = await db().tasks.get(id);
    return task && task.deletedAt === null ? task : null;
  }, [id]);
}

/** Las cinco vistas de Tareas (SPEC §8.3), ya repartidas y ordenadas. */
export function useTaskViews(date: LogicalDate | null): TaskViews | undefined {
  return useLiveQuery(async () => {
    if (!date) return undefined;
    return taskViews(await liveTasks(), date);
  }, [date]);
}

export function useTasksForDay(date: LogicalDate | null): Task[] | undefined {
  const views = useTaskViews(date);
  return views?.today;
}

export function useCategories(): Category[] | undefined {
  return useLiveQuery(async () => {
    const categories = await db().categories.toArray();
    return categories
      .filter((category) => category.deletedAt === null)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }, []);
}

export function useRoutines() {
  return useLiveQuery(async () => {
    const routines = await db().routines.toArray();
    return routines
      .filter((routine) => routine.deletedAt === null)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }, []);
}
