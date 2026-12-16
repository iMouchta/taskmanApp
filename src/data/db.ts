import Dexie, { type EntityTable, type Transaction } from "dexie";

import type {
  Account,
  Category,
  FinanceCategory,
  Habit,
  HabitLog,
  RestDay,
  Reward,
  RewardLedgerEntry,
  Routine,
  Settings,
  SyncTable,
  Task,
  Transaction as MoneyTransaction,
} from "@/domain/schemas";

/** Snapshot pendiente de enviar al servidor (ARCHITECTURE §4.3). */
export type OutboxEntry = {
  seq?: number;
  table: SyncTable;
  recordId: string;
  record: unknown;
  queuedAt: number;
};

/** Pares clave/valor solo del cliente: cursor de sync, clientId, temporizador… */
export type MetaEntry = {
  key: string;
  value: unknown;
};

export class FluxDatabase extends Dexie {
  settings!: EntityTable<Settings, "id">;
  categories!: EntityTable<Category, "id">;
  routines!: EntityTable<Routine, "id">;
  habits!: EntityTable<Habit, "id">;
  habit_logs!: EntityTable<HabitLog, "id">;
  rest_days!: EntityTable<RestDay, "id">;
  rewards!: EntityTable<Reward, "id">;
  reward_ledger!: EntityTable<RewardLedgerEntry, "id">;
  tasks!: EntityTable<Task, "id">;
  accounts!: EntityTable<Account, "id">;
  finance_categories!: EntityTable<FinanceCategory, "id">;
  transactions!: EntityTable<MoneyTransaction, "id">;
  outbox!: EntityTable<OutboxEntry, "seq">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor(name = "flux", options?: ConstructorParameters<typeof Dexie>[1]) {
    super(name, options);

    // ARCHITECTURE §4.5. Los repos filtran `deletedAt == null` por defecto.
    this.version(1).stores({
      settings: "id",
      categories: "id, order, updatedAt",
      routines: "id, order, updatedAt",
      habits: "id, routineId, polarity, order, updatedAt",
      habit_logs: "id, habitId, date, [habitId+date], updatedAt",
      rest_days: "id, date, updatedAt",
      rewards: "id, linkedHabitId, updatedAt",
      reward_ledger: "id, rewardId, weekId, habitLogId, updatedAt",
      tasks: "id, status, scheduledDate, dueDate, updatedAt",
      accounts: "id, order, updatedAt",
      finance_categories: "id, kind, updatedAt",
      transactions: "id, accountId, toAccountId, date, updatedAt",
      outbox: "++seq, [table+recordId], queuedAt",
      meta: "key",
    });
  }
}

/**
 * Tablas que el outbox puede tocar junto a la escritura, para declararlas
 * todas en la misma transacción (ARCHITECTURE §5.1).
 */
export const SYNC_STORE_NAMES = [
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
] as const satisfies readonly SyncTable[];

let instance: FluxDatabase | null = null;

/** Instancia única del navegador. Los tests crean la suya con `new FluxDatabase`. */
export function db(): FluxDatabase {
  instance ??= new FluxDatabase();
  return instance;
}

/** Solo para los tests: fija (o limpia) la instancia que devuelve `db()`. */
export function setDatabase(next: FluxDatabase | null): void {
  instance = next;
}

export type FluxTransaction = Transaction;
