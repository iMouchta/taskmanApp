/**
 * Acciones de las notificaciones (SPEC §9.1).
 *
 * El service worker puede recibir un toque con la app cerrada, así que la
 * escritura ocurre aquí, en el servidor: "Hecho" crea el registro del hábito,
 * "Hecha"/"Mañana" tocan la tarea y "En 1 h" programa un snooze. El cliente se
 * entera en su próxima sync, que es lo mismo que si lo hubiera escrito él.
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { versionAt } from "@/domain/habits";
import type { Habit, HabitLog, Settings, Task } from "@/domain/schemas";
import { addDays, logicalDate, type LogicalDate } from "@/domain/time";

import type { FluxServerDb } from "./db";
import { schema } from "./db";
import type { PushPayload } from "./push";
import { addSnooze } from "./scheduler";

export const actionSchema = z.object({
  action: z.enum(["done", "snooze", "task-done", "task-tomorrow"]),
  habitId: z.string().optional(),
  taskId: z.string().optional(),
  payload: z.unknown().optional(),
});

export type ActionRequest = z.infer<typeof actionSchema>;

export type ActionResult = { ok: boolean; reason?: string };

const HOUR_MS = 3_600_000;

function record<T>(
  database: FluxServerDb,
  table: keyof typeof schema.syncTables,
  id: string,
): T | null {
  const row = database
    .select()
    .from(schema.syncTables[table])
    .where(sql`${schema.syncTables[table].id} = ${id}`)
    .get();
  return row ? (row.record as T) : null;
}

/** Escribe un registro sincronizable con una `rev` nueva. */
function put<T extends { id: string; updatedAt: number; deletedAt: number | null }>(
  database: FluxServerDb,
  table: keyof typeof schema.syncTables,
  value: T,
): void {
  const revRow = database
    .select()
    .from(schema.serverMeta)
    .where(sql`${schema.serverMeta.key} = 'globalRev'`)
    .get();
  const rev = (typeof revRow?.value === "number" ? revRow.value : 0) + 1;

  database
    .insert(schema.syncTables[table])
    .values({
      id: value.id,
      record: value,
      updatedAt: value.updatedAt,
      deletedAt: value.deletedAt,
      rev,
    })
    .onConflictDoUpdate({
      target: schema.syncTables[table].id,
      set: { record: value, updatedAt: value.updatedAt, deletedAt: value.deletedAt, rev },
    })
    .run();

  database
    .insert(schema.serverMeta)
    .values({ key: "globalRev", value: rev })
    .onConflictDoUpdate({ target: schema.serverMeta.key, set: { value: rev } })
    .run();
}

export function applyNotificationAction(
  database: FluxServerDb,
  request: ActionRequest,
  now = Date.now(),
): ActionResult {
  const settings = database
    .select()
    .from(schema.syncTables.settings)
    .get()?.record as Settings | undefined;
  if (!settings) return { ok: false, reason: "sin ajustes" };

  const today = logicalDate(now, settings.timezone, settings.dayStartHour);

  switch (request.action) {
    case "done":
      return logHabit(database, request.habitId ?? null, today, now);
    case "snooze":
      return snooze(database, request, now);
    case "task-done":
      return closeTask(database, request.taskId ?? null, now);
    case "task-tomorrow":
      return postponeTask(database, request.taskId ?? null, today, now);
    default:
      return { ok: false, reason: "acción desconocida" };
  }
}

function logHabit(
  database: FluxServerDb,
  habitId: string | null,
  date: LogicalDate,
  now: number,
): ActionResult {
  if (!habitId) return { ok: false, reason: "falta el hábito" };
  const habit = record<Habit>(database, "habits", habitId);
  if (!habit) return { ok: false, reason: "hábito inexistente" };

  const measure = versionAt(habit, date)?.measure;
  const value =
    measure?.kind === "duration" ? measure.targetMin : measure?.kind === "count" ? measure.target : 1;

  const entry: HabitLog = {
    id: `notif:${habitId}:${date}`,
    habitId,
    date,
    value,
    coveredUnits: 0,
    source: "notification",
    occurredAt: now,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  put(database, "habit_logs", entry);
  return { ok: true };
}

function snooze(database: FluxServerDb, request: ActionRequest, now: number): ActionResult {
  const payload = request.payload as PushPayload | undefined;
  if (!payload) return { ok: false, reason: "falta el aviso" };

  addSnooze(database, {
    id: `snooze:${request.habitId ?? request.taskId ?? randomUUID()}:${now}`,
    kind: request.habitId ? "habit" : "task",
    refId: request.habitId ?? request.taskId ?? null,
    dueAt: now + HOUR_MS,
    payload,
  });
  return { ok: true };
}

function closeTask(database: FluxServerDb, taskId: string | null, now: number): ActionResult {
  if (!taskId) return { ok: false, reason: "falta la tarea" };
  const task = record<Task>(database, "tasks", taskId);
  if (!task) return { ok: false, reason: "tarea inexistente" };

  put(database, "tasks", {
    ...task,
    status: "completed",
    completedAt: now,
    remindAt: null,
    updatedAt: now,
  });
  return { ok: true };
}

function postponeTask(
  database: FluxServerDb,
  taskId: string | null,
  today: LogicalDate,
  now: number,
): ActionResult {
  if (!taskId) return { ok: false, reason: "falta la tarea" };
  const task = record<Task>(database, "tasks", taskId);
  if (!task) return { ok: false, reason: "tarea inexistente" };

  put(database, "tasks", {
    ...task,
    scheduledDate: addDays(today, 1),
    remindAt: null,
    updatedAt: now,
  });
  return { ok: true };
}
