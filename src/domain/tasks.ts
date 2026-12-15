/**
 * Tareas — SPEC §8.
 *
 * Las tareas no suman ni restan puntos: aquí solo viven las reglas de vencidas,
 * vistas, orden, posponer y subtareas. Todo puro.
 */
import type { Subtask, Task, TaskPriority, TaskStatus } from "./schemas";
import { addDays, diffDays, minutesOfDay, type LogicalDate } from "./time";

export const OPEN_STATUSES: TaskStatus[] = ["pending", "in_progress"];

export function isOpen(task: Task): boolean {
  return task.deletedAt === null && OPEN_STATUSES.includes(task.status);
}

export function liveTasks(tasks: Task[]): Task[] {
  return tasks.filter((task) => task.deletedAt === null);
}

/**
 * ¿Está vencida? (SPEC §8.2) `dueDate` anterior a hoy, o igual a hoy con la
 * `dueTime` ya pasada, y la tarea sigue abierta.
 */
export function isOverdue(
  task: Task,
  todayDate: LogicalDate,
  nowTime: string | null = null,
): boolean {
  if (!isOpen(task) || task.dueDate === null) return false;
  if (task.dueDate < todayDate) return true;
  if (task.dueDate > todayDate) return false;
  if (task.dueTime === null || nowTime === null) return false;
  return minutesOfDay(nowTime) > minutesOfDay(task.dueTime);
}

/** Días de retraso respecto del plazo (0 si no está vencida). */
export function daysOverdue(task: Task, todayDate: LogicalDate): number {
  if (task.dueDate === null || task.dueDate >= todayDate) return 0;
  return diffDays(task.dueDate, todayDate);
}

const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Orden de la lista de Hoy: vencidas, luego por hora, luego por prioridad. */
export function compareForToday(a: Task, b: Task, todayDate: LogicalDate): number {
  const overdueA = isOverdue(a, todayDate) ? 0 : 1;
  const overdueB = isOverdue(b, todayDate) ? 0 : 1;
  if (overdueA !== overdueB) return overdueA - overdueB;

  if (a.startTime !== b.startTime) {
    if (a.startTime === null) return 1;
    if (b.startTime === null) return -1;
    return a.startTime < b.startTime ? -1 : 1;
  }

  if (PRIORITY_ORDER[a.priority] !== PRIORITY_ORDER[b.priority]) {
    return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  }
  return a.order - b.order;
}

export type TaskViews = {
  /** Vencidas + programadas para hoy + con plazo hoy. */
  today: Task[];
  /** Agenda de los próximos 7 días, agrupada. */
  upcoming: Array<{ date: LogicalDate; tasks: Task[] }>;
  /** Más allá de 7 días. */
  later: Task[];
  /** Sin fecha ni plazo. */
  inbox: Task[];
  /** Completadas y descartadas (últimos 30 días). */
  done: Task[];
};

/** Las cuatro vistas de la pantalla de Tareas (SPEC §8.3). */
export function taskViews(
  tasks: Task[],
  todayDate: LogicalDate,
  options: { nowTime?: string | null; doneWindowDays?: number } = {},
): TaskViews {
  const nowTime = options.nowTime ?? null;
  const doneWindow = options.doneWindowDays ?? 30;
  const all = liveTasks(tasks);

  const today: Task[] = [];
  const upcomingByDate = new Map<LogicalDate, Task[]>();
  const later: Task[] = [];
  const inbox: Task[] = [];
  const done: Task[] = [];

  const horizon = addDays(todayDate, 7);

  for (const task of all) {
    if (!isOpen(task)) {
      const reference = task.scheduledDate ?? task.dueDate;
      const withinWindow =
        task.completedAt !== null || reference === null
          ? true
          : diffDays(reference, todayDate) <= doneWindow;
      if (withinWindow) done.push(task);
      continue;
    }

    const isForToday =
      isOverdue(task, todayDate, nowTime) ||
      task.scheduledDate === todayDate ||
      task.dueDate === todayDate;

    if (isForToday) {
      today.push(task);
      continue;
    }

    const reference = task.scheduledDate ?? task.dueDate;
    if (reference === null) {
      inbox.push(task);
      continue;
    }

    if (reference <= horizon) {
      const existing = upcomingByDate.get(reference);
      if (existing) existing.push(task);
      else upcomingByDate.set(reference, [task]);
    } else {
      later.push(task);
    }
  }

  today.sort((a, b) => compareForToday(a, b, todayDate));
  for (const list of upcomingByDate.values()) {
    list.sort((a, b) => compareForToday(a, b, todayDate));
  }
  later.sort((a, b) => compareForToday(a, b, todayDate));
  inbox.sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.order - b.order,
  );
  done.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

  return {
    today,
    upcoming: [...upcomingByDate.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([date, list]) => ({ date, tasks: list })),
    later,
    inbox,
    done,
  };
}

/* -------------------------------------------------------------------------- */
/* Acciones                                                                    */
/* -------------------------------------------------------------------------- */

export type PostponeResult = {
  task: Task;
  /** Aviso cuando la nueva fecha queda después del plazo (no bloquea). */
  warning: string | null;
};

/** Posponer: programar para mañana (SPEC §8.2, §13.12). */
export function postpone(task: Task, todayDate: LogicalDate, now: number): PostponeResult {
  const base =
    task.scheduledDate && task.scheduledDate > todayDate ? task.scheduledDate : todayDate;
  const scheduledDate = addDays(base, 1);
  const warning =
    task.dueDate !== null && scheduledDate > task.dueDate ? "Queda después del plazo" : null;
  return {
    task: { ...task, scheduledDate, updatedAt: now },
    warning,
  };
}

export function complete(task: Task, now: number): Task {
  return { ...task, status: "completed", completedAt: now, updatedAt: now };
}

export function reopen(task: Task, now: number): Task {
  return { ...task, status: "pending", completedAt: null, updatedAt: now };
}

export function discard(task: Task, now: number): Task {
  return { ...task, status: "discarded", completedAt: null, updatedAt: now };
}

export function start(task: Task, now: number): Task {
  return { ...task, status: "in_progress", updatedAt: now };
}

/* -------------------------------------------------------------------------- */
/* Subtareas                                                                   */
/* -------------------------------------------------------------------------- */

export function toggleSubtask(task: Task, subtaskId: string, now: number): Task {
  return {
    ...task,
    subtasks: task.subtasks.map((subtask) =>
      subtask.id === subtaskId ? { ...subtask, done: !subtask.done } : subtask,
    ),
    updatedAt: now,
  };
}

export function subtaskProgress(task: Task): { done: number; total: number } {
  return {
    done: task.subtasks.filter((subtask) => subtask.done).length,
    total: task.subtasks.length,
  };
}

/**
 * Completar todas las subtareas **sugiere** completar la tarea; no la completa
 * sola (SPEC §8.2).
 */
export function suggestsCompletion(task: Task): boolean {
  if (task.subtasks.length === 0) return false;
  if (!isOpen(task)) return false;
  return task.subtasks.every((subtask) => subtask.done);
}

export function sortSubtasks(subtasks: Subtask[]): Subtask[] {
  return [...subtasks].sort((a, b) => a.order - b.order);
}

/* -------------------------------------------------------------------------- */
/* Conversión a hábito                                                         */
/* -------------------------------------------------------------------------- */

/**
 * ¿Conviene sugerir "¿Se repite? Créalo como hábito"? (SPEC §8)
 * Se sugiere cuando el título coincide con un hábito existente o incluye
 * palabras de repetición.
 */
export function suggestsHabit(
  title: string,
  habitNames: string[],
): { suggest: boolean; matchedHabit: string | null } {
  const normalized = title.trim().toLowerCase();
  if (normalized === "") return { suggest: false, matchedHabit: null };

  const matched = habitNames.find((name) => {
    const habitName = name.trim().toLowerCase();
    return habitName !== "" && (normalized === habitName || normalized.includes(habitName));
  });
  if (matched) return { suggest: true, matchedHabit: matched };

  const repetitionWords = [
    "todos los días",
    "cada día",
    "diario",
    "cada semana",
    "semanal",
    "todas las semanas",
    "cada mañana",
    "cada noche",
  ];
  const suggest = repetitionWords.some((word) => normalized.includes(word));
  return { suggest, matchedHabit: null };
}
