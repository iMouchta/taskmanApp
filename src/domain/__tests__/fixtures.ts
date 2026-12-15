/**
 * Constructores de datos para los tests del dominio.
 * No es un archivo de pruebas: solo arma entidades válidas con poco ruido.
 */
import type {
  Account,
  FinanceCategory,
  Habit,
  HabitLog,
  Measure,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Schedule,
  Settings,
  Task,
  Transaction,
} from "../schemas";
import { defaultSettings } from "../schemas";
import { asLogicalDate, type LogicalDate, type TimeSettings } from "../time";

export const TZ = "America/La_Paz";
export const TIME: TimeSettings = { timezone: TZ, dayStartHour: 4 };
export const T0 = Date.UTC(2026, 10, 1, 12, 0, 0); // instante base para createdAt

export function d(date: string): LogicalDate {
  return asLogicalDate(date);
}

export function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...defaultSettings(T0, TZ), displayName: "Jonathan", ...overrides };
}

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

export function resetIds(): void {
  seq = 0;
}

export function habit(overrides: Partial<Habit> & { name: string }): Habit {
  const measure: Measure =
    overrides.polarity === "quit"
      ? { kind: "count", target: 0, unit: "cigarrillos" }
      : { kind: "check" };
  const schedule: Schedule = { type: "daily" };
  return {
    id: overrides.id ?? nextId("habit"),
    emoji: "✦",
    polarity: overrides.polarity ?? "build",
    categoryId: null,
    routineId: null,
    order: 0,
    tone: "cyan",
    versions: overrides.versions ?? [
      {
        effectiveFrom: d("2026-01-01"),
        schedule,
        measure,
        difficulty: 1,
      },
    ],
    reminders: overrides.reminders ?? [],
    archivedAt: overrides.archivedAt ?? null,
    createdAt: overrides.createdAt ?? T0,
    updatedAt: overrides.updatedAt ?? T0,
    deletedAt: overrides.deletedAt ?? null,
    ...overrides,
  };
}

/** Hábito bueno con una sola versión. */
export function buildHabit(
  name: string,
  version: {
    schedule: Schedule;
    measure?: Measure;
    difficulty?: 1 | 2 | 3;
    effectiveFrom?: string;
  },
  overrides: Partial<Habit> = {},
): Habit {
  return habit({
    name,
    polarity: "build",
    versions: [
      {
        effectiveFrom: d(version.effectiveFrom ?? "2026-01-01"),
        schedule: version.schedule,
        measure: version.measure ?? { kind: "check" },
        difficulty: version.difficulty ?? 1,
      },
    ],
    ...overrides,
  });
}

/** Hábito malo (siempre aplica todos los días). */
export function quitHabit(
  name: string,
  options: { difficulty?: 1 | 2 | 3; unit?: string; effectiveFrom?: string } = {},
  overrides: Partial<Habit> = {},
): Habit {
  return habit({
    name,
    polarity: "quit",
    versions: [
      {
        effectiveFrom: d(options.effectiveFrom ?? "2026-01-01"),
        schedule: { type: "daily" },
        measure: { kind: "count", target: 0, unit: options.unit ?? "cigarrillos" },
        difficulty: options.difficulty ?? 3,
      },
    ],
    ...overrides,
  });
}

export function log(
  habitId: string,
  date: string,
  value = 1,
  options: { coveredUnits?: number; occurredAt?: number; id?: string } = {},
): HabitLog {
  return {
    id: options.id ?? nextId("log"),
    habitId,
    date: d(date),
    value,
    coveredUnits: options.coveredUnits ?? 0,
    occurredAt: options.occurredAt ?? T0,
    source: "app",
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  };
}

export function restDay(date: string): RestDay {
  return {
    id: nextId("rest"),
    date: d(date),
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  };
}

export function reward(overrides: Partial<Reward> = {}): Reward {
  return {
    id: overrides.id ?? nextId("reward"),
    name: "Cigarrillo",
    emoji: "◆",
    unitLabel: "cigarrillo",
    linkedHabitId: null,
    tiers: [
      { minWeekPercent: 70, units: 1 },
      { minWeekPercent: 90, units: 2 },
    ],
    maxStock: 6,
    active: true,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

export function ledgerEntry(
  overrides: Partial<RewardLedgerEntry> & { rewardId: string },
): RewardLedgerEntry {
  return {
    id: overrides.id ?? nextId("ledger"),
    kind: overrides.kind ?? "grant",
    units: overrides.units ?? 1,
    weekId: overrides.weekId ?? null,
    habitLogId: overrides.habitLogId ?? null,
    occurredAt: overrides.occurredAt ?? T0,
    note: overrides.note ?? null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

export function task(overrides: Partial<Task> & { title: string }): Task {
  return {
    id: overrides.id ?? nextId("task"),
    description: null,
    status: "pending",
    priority: "low",
    categoryId: null,
    scheduledDate: null,
    startTime: null,
    estimateMin: null,
    dueDate: null,
    dueTime: null,
    subtasks: [],
    remindAt: null,
    completedAt: null,
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

export function account(overrides: Partial<Account> & { name: string }): Account {
  return {
    id: overrides.id ?? nextId("account"),
    kind: "cash",
    emoji: "◆",
    initialBalance: 0,
    archivedAt: null,
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

export function financeCategory(
  overrides: Partial<FinanceCategory> & { name: string; kind: FinanceCategory["kind"] },
): FinanceCategory {
  return {
    id: overrides.id ?? nextId("fincat"),
    emoji: "·",
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

export function transaction(
  overrides: Omit<Partial<Transaction>, "date"> & {
    accountId: string;
    amount: number;
    date: string;
  },
): Transaction {
  return {
    id: overrides.id ?? nextId("tx"),
    type: overrides.type ?? "expense",
    toAccountId: overrides.toAccountId ?? null,
    categoryId: overrides.categoryId ?? null,
    description: overrides.description ?? null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
    date: d(overrides.date),
  };
}
