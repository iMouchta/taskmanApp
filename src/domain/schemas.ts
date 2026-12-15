/**
 * Esquemas zod de todas las entidades sincronizables + Settings.
 *
 * Fuente de verdad de los tipos del proyecto (SPEC §3, §4, §6, §8, §10 y
 * ARCHITECTURE §4). Los usan por igual el cliente, los repos, el motor de sync y
 * el servidor, así que aquí no puede entrar nada de React, Dexie ni Node.
 */
import { z } from "zod";

import { isLogicalDate, isTimeOfDay, type LogicalDate } from "./time";

/* -------------------------------------------------------------------------- */
/* Primitivos                                                                  */
/* -------------------------------------------------------------------------- */

export const logicalDateSchema = z.custom<LogicalDate>(
  (value) => typeof value === "string" && isLogicalDate(value),
  { message: "Fecha lógica inválida (se espera YYYY-MM-DD)" },
);

export const timeOfDaySchema = z.custom<string>(
  (value) => typeof value === "string" && isTimeOfDay(value),
  { message: "Hora inválida (se espera HH:MM)" },
);

export const weekIdSchema = z.string().regex(/^\d{4}-W\d{2}$/, "Semana inválida (YYYY-Www)");
export const monthIdSchema = z.string().regex(/^\d{4}-\d{2}$/, "Mes inválido (YYYY-MM)");

/** epoch ms */
export const instantSchema = z.number().int().nonnegative();

export const isoWeekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

export const toneSchema = z.enum(["pink", "cyan", "lime", "violet", "amber"]);
export const blockSchema = z.enum(["morning", "afternoon", "night"]);

/** Campos comunes de toda entidad sincronizable. */
const syncableFields = {
  createdAt: instantSchema,
  updatedAt: instantSchema,
  deletedAt: instantSchema.nullable(),
};

/* -------------------------------------------------------------------------- */
/* Settings (ARCHITECTURE §4.2)                                                */
/* -------------------------------------------------------------------------- */

export const notificationSlotSchema = z.object({
  enabled: z.boolean(),
  time: timeOfDaySchema,
});

export const settingsSchema = z.object({
  id: z.literal("settings"),
  displayName: z.string(),
  timezone: z.string().min(1),
  dayStartHour: z.number().int().min(0).max(6),
  blockBounds: z.object({
    afternoon: timeOfDaySchema,
    night: timeOfDaySchema,
  }),
  restDaysPerMonth: z.number().int().min(0).max(31),
  globalStreakThreshold: z.number().int().min(0).max(100),
  currency: z.string().length(3).nullable(),
  notifications: z.object({
    dailySummary: notificationSlotSchema,
    morningSummary: notificationSlotSchema,
    weeklyPreview: notificationSlotSchema,
    weeklyClose: notificationSlotSchema,
    monthly: notificationSlotSchema,
    quietHours: z.object({ start: timeOfDaySchema, end: timeOfDaySchema }),
  }),
  onboardingDoneAt: instantSchema.nullable(),
  createdAt: instantSchema,
  updatedAt: instantSchema,
  deletedAt: z.null(),
});

/* -------------------------------------------------------------------------- */
/* Categorías de tareas                                                        */
/* -------------------------------------------------------------------------- */

export const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  emoji: z.string().min(1),
  tone: toneSchema,
  order: z.number().int(),
  ...syncableFields,
});

/* -------------------------------------------------------------------------- */
/* Rutinas (SPEC §4.1)                                                         */
/* -------------------------------------------------------------------------- */

export const routineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  emoji: z.string().min(1),
  tone: toneSchema,
  block: blockSchema,
  startTime: timeOfDaySchema.nullable(),
  order: z.number().int(),
  ...syncableFields,
});

/* -------------------------------------------------------------------------- */
/* Hábitos (SPEC §3.1)                                                         */
/* -------------------------------------------------------------------------- */

export const polaritySchema = z.enum(["build", "quit"]);

export const measureSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("check") }),
  z.object({ kind: z.literal("duration"), targetMin: z.number().int().positive() }),
  z.object({
    kind: z.literal("count"),
    target: z.number().int().nonnegative(),
    unit: z.string().min(1),
  }),
]);

export const scheduleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({ type: z.literal("weekdays"), days: z.array(isoWeekdaySchema).min(1) }),
  z.object({
    type: z.literal("perWeek"),
    times: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
      z.literal(7),
    ]),
  }),
]);

export const difficultySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const habitVersionSchema = z.object({
  effectiveFrom: logicalDateSchema,
  schedule: scheduleSchema,
  measure: measureSchema,
  difficulty: difficultySchema,
});

export const reminderSchema = z.object({
  id: z.string().min(1),
  time: timeOfDaySchema,
  days: z.array(isoWeekdaySchema).min(1),
  onlyIfBehind: z.boolean(),
});

export const habitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  emoji: z.string().min(1),
  polarity: polaritySchema,
  categoryId: z.string().nullable(),
  routineId: z.string().nullable(),
  order: z.number().int(),
  tone: toneSchema,
  versions: z.array(habitVersionSchema).min(1),
  reminders: z.array(reminderSchema),
  archivedAt: instantSchema.nullable(),
  ...syncableFields,
});

export const habitLogSourceSchema = z.enum(["app", "notification", "deck", "timer"]);

export const habitLogSchema = z.object({
  id: z.string().min(1),
  habitId: z.string().min(1),
  date: logicalDateSchema,
  value: z.number().nonnegative(),
  coveredUnits: z.number().nonnegative(),
  occurredAt: instantSchema,
  source: habitLogSourceSchema,
  ...syncableFields,
});

export const restDaySchema = z.object({
  id: z.string().min(1),
  date: logicalDateSchema,
  ...syncableFields,
});

/* -------------------------------------------------------------------------- */
/* Recompensas (SPEC §6.1)                                                     */
/* -------------------------------------------------------------------------- */

export const rewardTierSchema = z.object({
  minWeekPercent: z.number().min(0).max(100),
  units: z.number().int().positive(),
});

export const rewardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  emoji: z.string().min(1),
  unitLabel: z.string().min(1),
  linkedHabitId: z.string().nullable(),
  tiers: z.array(rewardTierSchema),
  maxStock: z.number().int().nonnegative().nullable(),
  active: z.boolean(),
  ...syncableFields,
});

export const rewardLedgerKindSchema = z.enum(["grant", "redeem", "adjust"]);

export const rewardLedgerEntrySchema = z.object({
  id: z.string().min(1),
  rewardId: z.string().min(1),
  kind: rewardLedgerKindSchema,
  units: z.number().int(),
  weekId: weekIdSchema.nullable(),
  habitLogId: z.string().nullable(),
  occurredAt: instantSchema,
  note: z.string().nullable(),
  ...syncableFields,
});

/* -------------------------------------------------------------------------- */
/* Tareas (SPEC §8.1)                                                          */
/* -------------------------------------------------------------------------- */

export const taskStatusSchema = z.enum(["pending", "in_progress", "completed", "discarded"]);
export const taskPrioritySchema = z.enum(["low", "medium", "high"]);

export const subtaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  done: z.boolean(),
  order: z.number().int(),
});

export const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  categoryId: z.string().nullable(),
  scheduledDate: logicalDateSchema.nullable(),
  startTime: timeOfDaySchema.nullable(),
  estimateMin: z.number().int().positive().nullable(),
  dueDate: logicalDateSchema.nullable(),
  dueTime: timeOfDaySchema.nullable(),
  subtasks: z.array(subtaskSchema),
  remindAt: instantSchema.nullable(),
  completedAt: instantSchema.nullable(),
  order: z.number().int(),
  ...syncableFields,
});

/* -------------------------------------------------------------------------- */
/* Finanzas (SPEC §10)                                                         */
/* -------------------------------------------------------------------------- */

export const accountKindSchema = z.enum(["cash", "bank", "wallet"]);

export const accountSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: accountKindSchema,
  emoji: z.string().min(1),
  initialBalance: z.number().int(),
  archivedAt: instantSchema.nullable(),
  order: z.number().int(),
  ...syncableFields,
});

export const financeCategoryKindSchema = z.enum(["income", "expense"]);

export const financeCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  emoji: z.string().min(1),
  kind: financeCategoryKindSchema,
  ...syncableFields,
});

export const transactionTypeSchema = z.enum(["income", "expense", "transfer"]);

export const transactionSchema = z
  .object({
    id: z.string().min(1),
    type: transactionTypeSchema,
    accountId: z.string().min(1),
    toAccountId: z.string().nullable(),
    amount: z.number().int().positive(),
    categoryId: z.string().nullable(),
    date: logicalDateSchema,
    description: z.string().nullable(),
    ...syncableFields,
  })
  .refine((tx) => (tx.type === "transfer" ? tx.toAccountId !== null : tx.toAccountId === null), {
    message: "Solo las transferencias llevan cuenta de destino",
    path: ["toAccountId"],
  })
  .refine((tx) => (tx.type === "transfer" ? tx.categoryId === null : true), {
    message: "Las transferencias no llevan categoría",
    path: ["categoryId"],
  })
  .refine((tx) => tx.toAccountId !== tx.accountId, {
    message: "La cuenta de destino debe ser distinta",
    path: ["toAccountId"],
  });

/* -------------------------------------------------------------------------- */
/* Tablas sincronizables                                                       */
/* -------------------------------------------------------------------------- */

export const SYNC_TABLES = [
  "settings",
  "categories",
  "routines",
  "habits",
  "habit_logs",
  "rest_days",
  "rewards",
  "reward_ledger",
  "tasks",
  "accounts",
  "finance_categories",
  "transactions",
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export const syncTableSchema = z.enum(SYNC_TABLES);

/** Esquema de cada tabla, para validar tanto en el cliente como en `/api/sync`. */
export const tableSchemas = {
  settings: settingsSchema,
  categories: categorySchema,
  routines: routineSchema,
  habits: habitSchema,
  habit_logs: habitLogSchema,
  rest_days: restDaySchema,
  rewards: rewardSchema,
  reward_ledger: rewardLedgerEntrySchema,
  tasks: taskSchema,
  accounts: accountSchema,
  finance_categories: financeCategorySchema,
  transactions: transactionSchema,
} as const satisfies Record<SyncTable, z.ZodType>;

/* -------------------------------------------------------------------------- */
/* Tipos inferidos                                                             */
/* -------------------------------------------------------------------------- */

export type Settings = z.infer<typeof settingsSchema>;
export type NotificationSlot = z.infer<typeof notificationSlotSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Routine = z.infer<typeof routineSchema>;
export type Block = z.infer<typeof blockSchema>;
export type Tone = z.infer<typeof toneSchema>;
export type Polarity = z.infer<typeof polaritySchema>;
export type Measure = z.infer<typeof measureSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type Difficulty = z.infer<typeof difficultySchema>;
export type HabitVersion = z.infer<typeof habitVersionSchema>;
export type Reminder = z.infer<typeof reminderSchema>;
export type Habit = z.infer<typeof habitSchema>;
export type HabitLog = z.infer<typeof habitLogSchema>;
export type HabitLogSource = z.infer<typeof habitLogSourceSchema>;
export type RestDay = z.infer<typeof restDaySchema>;
export type RewardTier = z.infer<typeof rewardTierSchema>;
export type Reward = z.infer<typeof rewardSchema>;
export type RewardLedgerKind = z.infer<typeof rewardLedgerKindSchema>;
export type RewardLedgerEntry = z.infer<typeof rewardLedgerEntrySchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;
export type Subtask = z.infer<typeof subtaskSchema>;
export type Task = z.infer<typeof taskSchema>;
export type AccountKind = z.infer<typeof accountKindSchema>;
export type Account = z.infer<typeof accountSchema>;
export type FinanceCategoryKind = z.infer<typeof financeCategoryKindSchema>;
export type FinanceCategory = z.infer<typeof financeCategorySchema>;
export type TransactionType = z.infer<typeof transactionTypeSchema>;
export type Transaction = z.infer<typeof transactionSchema>;
export type IsoWeekday = z.infer<typeof isoWeekdaySchema>;

/* -------------------------------------------------------------------------- */
/* Valores por defecto                                                         */
/* -------------------------------------------------------------------------- */

/** Settings por defecto (ARCHITECTURE §4.2). La zona entra desde el dispositivo. */
export function defaultSettings(now: number, timezone: string): Settings {
  return {
    id: "settings",
    displayName: "",
    timezone,
    dayStartHour: 4,
    blockBounds: { afternoon: "12:00", night: "19:00" },
    restDaysPerMonth: 4,
    globalStreakThreshold: 70,
    currency: null,
    notifications: {
      dailySummary: { enabled: true, time: "21:30" },
      morningSummary: { enabled: false, time: "08:00" },
      weeklyPreview: { enabled: true, time: "20:00" },
      weeklyClose: { enabled: true, time: "08:00" },
      monthly: { enabled: true, time: "09:00" },
      quietHours: { start: "23:00", end: "07:00" },
    },
    onboardingDoneAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}
