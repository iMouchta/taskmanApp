/**
 * Scheduler del servidor (ARCHITECTURE §6.5).
 *
 * Un tick alineado al minuto. En cada tick decide qué avisos tocan usando el
 * dominio puro (`src/domain/reminders.ts` y `summaries.ts`), respeta las horas
 * de silencio y la ventana de recuperación de 10 minutos, y nunca repite un
 * aviso: cada uno tiene una clave en `notification_log`.
 *
 * El "ahora" entra como parámetro, así que un test puede recorrer una semana
 * entera sin esperar.
 */
import { sql } from "drizzle-orm";

import {
  habitReminderSchedule,
  isFireable,
  shouldSendHabitReminder,
  shouldSendTaskReminder,
  summarySchedule,
  type SummaryKind,
} from "@/domain/reminders";
import { dayProgress, indexLogs } from "@/domain/habits";
import {
  dailySummary,
  monthlySummary,
  morningSummary,
  weeklyClose,
  weeklyPreview,
  type SummaryInput,
} from "@/domain/summaries";
import type {
  Account,
  Habit,
  HabitLog,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Settings,
  Task,
  Transaction,
} from "@/domain/schemas";
import {
  addDays,
  logicalDate,
  monthId as monthIdOf,
  weekId as weekIdOf,
  type LogicalDate,
} from "@/domain/time";

import { db as defaultDb, schema, type FluxServerDb } from "./db";
import { log } from "./logger";
import { sendPush, type PushPayload, type Sender } from "./push";
import { runServerWeeklyClose } from "./weeklyClose";

export type TickOptions = {
  now?: number;
  sender?: Sender;
};

export type TickResult = {
  /** Claves de los avisos enviados en este tick. */
  sent: string[];
  skipped: Array<{ key: string; reason: string }>;
};

function records<T>(database: FluxServerDb, table: keyof typeof schema.syncTables): T[] {
  return database
    .select()
    .from(schema.syncTables[table])
    .all()
    .map((row) => row.record as T)
    .filter((record) => (record as { deletedAt: number | null }).deletedAt === null);
}

function alreadySent(database: FluxServerDb, key: string): boolean {
  const row = database
    .select()
    .from(schema.notificationLog)
    .where(sql`${schema.notificationLog.key} = ${key}`)
    .get();
  return row !== undefined;
}

function remember(
  database: FluxServerDb,
  key: string,
  kind: string,
  payload: PushPayload,
  now: number,
): void {
  database
    .insert(schema.notificationLog)
    .values({ key, sentAt: now, kind, payload })
    .onConflictDoNothing()
    .run();
}

/** Un tick del scheduler: decide, envía y anota. */
export async function tick(
  database: FluxServerDb,
  options: TickOptions = {},
): Promise<TickResult> {
  const now = options.now ?? Date.now();
  const result: TickResult = { sent: [], skipped: [] };

  const settings = records<Settings>(database, "settings")[0];
  if (!settings) return result;

  const today = logicalDate(now, settings.timezone, settings.dayStartHour);
  const data = loadData(database, settings);

  await runHabitReminders(database, { settings, today, now, data, options, result });
  await runTaskReminders(database, { settings, now, data, options, result });
  await runSnoozes(database, { settings, today, now, data, options, result });
  await runSummaries(database, { settings, today, now, data, options, result });

  return result;
}

type Data = {
  habits: Habit[];
  logs: HabitLog[];
  restDays: RestDay[];
  tasks: Task[];
  rewards: Reward[];
  ledger: RewardLedgerEntry[];
  accounts: Account[];
  transactions: Transaction[];
  summaryInput: SummaryInput;
};

function loadData(database: FluxServerDb, settings: Settings): Data {
  const habits = records<Habit>(database, "habits");
  const logs = records<HabitLog>(database, "habit_logs");
  const restDays = records<RestDay>(database, "rest_days");
  const tasks = records<Task>(database, "tasks");
  const rewards = records<Reward>(database, "rewards");
  const ledger = records<RewardLedgerEntry>(database, "reward_ledger");
  const accounts = records<Account>(database, "accounts");
  const transactions = records<Transaction>(database, "transactions");

  return {
    habits,
    logs,
    restDays,
    tasks,
    rewards,
    ledger,
    accounts,
    transactions,
    summaryInput: {
      habits,
      logs,
      restDays,
      tasks,
      rewards,
      ledger,
      accounts,
      transactions,
      settings: { timezone: settings.timezone, dayStartHour: settings.dayStartHour },
    },
  };
}

type Step = {
  settings: Settings;
  today?: LogicalDate;
  now: number;
  data: Data;
  options: TickOptions;
  result: TickResult;
};

async function deliver(
  database: FluxServerDb,
  key: string,
  kind: string,
  payload: PushPayload,
  step: Step,
): Promise<void> {
  if (alreadySent(database, key)) {
    step.result.skipped.push({ key, reason: "already-sent" });
    return;
  }
  await sendPush(database, payload, { sender: step.options.sender, now: step.now });
  remember(database, key, kind, payload, step.now);
  step.result.sent.push(key);
}

/* -------------------------------------------------------------------------- */
/* Recordatorios de hábitos                                                    */
/* -------------------------------------------------------------------------- */

async function runHabitReminders(database: FluxServerDb, step: Step): Promise<void> {
  const today = step.today!;
  const { settings, now, data } = step;
  const index = indexLogs(data.logs);
  const restDay = data.restDays.some((day) => day.date === today);

  for (const entry of habitReminderSchedule(data.habits, today, settings)) {
    const key = `habit:${entry.habit.id}:${today}:${entry.reminder.time}`;
    const window = isFireable(entry.fireAt, now, settings);
    if (!window.send) {
      step.result.skipped.push({ key, reason: window.reason });
      continue;
    }

    const progress = dayProgress(entry.habit, today, index.forHabitOn(entry.habit.id, today));
    const decision = shouldSendHabitReminder({
      habit: entry.habit,
      reminder: entry.reminder,
      date: today,
      now,
      settings,
      isRestDay: restDay,
      fulfilledToday: progress.credit >= 1,
      perWeek: perWeekState(entry.habit, today, data) ?? null,
    });

    if (!decision.send) {
      step.result.skipped.push({ key, reason: decision.reason });
      continue;
    }

    await deliver(
      database,
      key,
      "habit-reminder",
      {
        title: entry.habit.name,
        body: "¿Lo hacemos ahora?",
        tag: `habit-${entry.habit.id}-${today}`,
        url: `/habitos/${entry.habit.id}`,
        actions: [
          { action: "done", title: "Hecho" },
          { action: "snooze", title: "En 1 h" },
        ],
        data: { kind: "habit-reminder", habitId: entry.habit.id, date: today },
      },
      step,
    );
  }
}

/** Cuántas veces falta cumplir un hábito `perWeek` esta semana. */
function perWeekState(
  habit: Habit,
  date: LogicalDate,
  data: Data,
): { done: number; target: number; remaining: number } | undefined {
  const weekId = weekIdOf(date);
  const index = indexLogs(data.logs);
  const version = habit.versions.at(-1);
  if (version?.schedule.type !== "perWeek") return undefined;

  const done = data.logs.filter(
    (entry) =>
      entry.habitId === habit.id &&
      weekIdOf(entry.date) === weekId &&
      dayProgress(habit, entry.date, index.forHabitOn(habit.id, entry.date)).credit >= 1,
  ).length;

  const target = version.schedule.times;
  return { done, target, remaining: Math.max(0, target - done) };
}

/* -------------------------------------------------------------------------- */
/* Recordatorios de tareas                                                     */
/* -------------------------------------------------------------------------- */

async function runTaskReminders(database: FluxServerDb, step: Step): Promise<void> {
  for (const task of step.data.tasks) {
    if (task.remindAt === null) continue;
    const key = `task:${task.id}:${task.remindAt}`;
    const decision = shouldSendTaskReminder({ task, now: step.now, settings: step.settings });
    if (!decision.send) {
      if (decision.reason !== "not-due") step.result.skipped.push({ key, reason: decision.reason });
      continue;
    }

    await deliver(
      database,
      key,
      "task-reminder",
      {
        title: task.title,
        body: task.dueDate ? `Plazo: ${task.dueDate}` : "Te lo recuerdo",
        tag: `task-${task.id}`,
        url: "/tareas",
        actions: [
          { action: "task-done", title: "Hecha" },
          { action: "task-tomorrow", title: "Mañana" },
        ],
        data: { kind: "task-reminder", taskId: task.id },
      },
      step,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Snoozes ("En 1 h")                                                           */
/* -------------------------------------------------------------------------- */

export function addSnooze(
  database: FluxServerDb,
  snooze: { id: string; kind: string; refId: string | null; dueAt: number; payload: PushPayload },
): void {
  database
    .insert(schema.snoozes)
    .values({
      id: snooze.id,
      kind: snooze.kind,
      refId: snooze.refId,
      dueAt: snooze.dueAt,
      payload: snooze.payload,
    })
    .onConflictDoNothing()
    .run();
}

async function runSnoozes(database: FluxServerDb, step: Step): Promise<void> {
  const due = database
    .select()
    .from(schema.snoozes)
    .where(sql`${schema.snoozes.dueAt} <= ${step.now}`)
    .all();

  for (const row of due) {
    database.delete(schema.snoozes).where(sql`${schema.snoozes.id} = ${row.id}`).run();

    const window = isFireable(row.dueAt, step.now, step.settings);
    if (!window.send) {
      step.result.skipped.push({ key: `snooze:${row.id}`, reason: window.reason });
      continue;
    }

    const payload = row.payload as PushPayload;
    // Se pospone una sola vez: el aviso reprogramado ya no ofrece "En 1 h".
    await deliver(
      database,
      `snooze:${row.id}`,
      "snooze",
      { ...payload, actions: payload.actions?.filter((action) => action.action !== "snooze") },
      step,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Resúmenes                                                                   */
/* -------------------------------------------------------------------------- */

async function runSummaries(database: FluxServerDb, step: Step): Promise<void> {
  const today = step.today!;

  for (const slot of summarySchedule(today, step.settings)) {
    const key = `summary:${slot.kind}:${today}`;
    const window = isFireable(slot.fireAt, step.now, step.settings);
    if (!window.send) {
      step.result.skipped.push({ key, reason: window.reason });
      continue;
    }

    // El cierre semanal concede las recompensas antes de contarlas.
    if (slot.kind === "weeklyClose") runServerWeeklyClose(database, step.now);

    const payload = summaryPayload(slot.kind, today, step);
    if (!payload) continue;

    await deliver(database, key, `summary-${slot.kind}`, payload, step);
  }
}

function summaryPayload(kind: SummaryKind, today: LogicalDate, step: Step): PushPayload | null {
  const input = step.data.summaryInput;

  switch (kind) {
    case "daily": {
      const summary = dailySummary(today, input);
      return {
        title: "Tu día",
        body: summary.text,
        tag: `summary-daily-${today}`,
        url: `/resumen/dia/${today}`,
        data: { kind: "summary", summary: "daily", date: today },
      };
    }
    case "morning": {
      const summary = morningSummary(today, input);
      return {
        title: "Buenos días",
        body: summary.text,
        tag: `summary-morning-${today}`,
        url: "/",
        data: { kind: "summary", summary: "morning", date: today },
      };
    }
    case "weeklyPreview": {
      const summary = weeklyPreview(today, input);
      return {
        title: "Cómo va la semana",
        body: summary.text,
        tag: `summary-week-preview-${today}`,
        url: "/progreso",
        data: { kind: "summary", summary: "weeklyPreview", date: today },
      };
    }
    case "weeklyClose": {
      const weekId = weekIdOf(addDays(today, -1));
      const summary = weeklyClose(weekId, input);
      return {
        title: `Semana ${weekId}`,
        body: summary.text,
        tag: `summary-week-close-${weekId}`,
        url: "/recompensas",
        data: { kind: "summary", summary: "weeklyClose", weekId },
      };
    }
    case "monthly": {
      const monthId = monthIdOf(addDays(today, -1));
      const summary = monthlySummary(monthId, input);
      return {
        title: `Mes ${monthId}`,
        body: summary.text,
        tag: `summary-month-${monthId}`,
        url: "/progreso",
        data: { kind: "summary", summary: "monthly", monthId },
      };
    }
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Bucle real                                                                  */
/* -------------------------------------------------------------------------- */

let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

/** Arranca el tick alineado al minuto. Devuelve cómo pararlo. */
export function startScheduler(database: FluxServerDb): () => void {
  const schedule = () => {
    const delay = 60_000 - (Date.now() % 60_000);
    timer = setTimeout(() => {
      void tick(database)
        .then((result) => {
          if (result.sent.length > 0) log.info("Avisos enviados", { keys: result.sent });
        })
        .catch((error: unknown) => {
          log.error("Fallo en el tick del scheduler", {
            message: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(schedule);
    }, delay);
  };

  schedule();
  log.info("Scheduler en marcha");

  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    started = false;
  };
}

/**
 * Arranca el scheduler una sola vez con la base por defecto. Lo llama el entry
 * del servidor al cargarse; con `FLUX_SCHEDULER=0` no se arranca (útil en
 * desarrollo o al restaurar una copia).
 */
export function startSchedulerOnce(): void {
  if (started) return;
  if (process.env.FLUX_SCHEDULER === "0") return;
  started = true;

  try {
    startScheduler(defaultDb());
  } catch (error) {
    started = false;
    log.error("No se pudo arrancar el scheduler", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
