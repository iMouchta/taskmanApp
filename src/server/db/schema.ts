/**
 * Esquema SQLite (ARCHITECTURE §6.3).
 *
 * Las tablas sincronizables guardan el registro completo como JSON más las
 * columnas que el servidor necesita para el protocolo (`updated_at`, `rev`,
 * `deleted_at`): el dominio ya valida la forma con zod, así que duplicar cada
 * campo en columnas solo daría dos fuentes de verdad.
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { SYNC_TABLES, type SyncTable } from "@/domain/schemas";

/** Una tabla espejo por cada tabla sincronizable. */
function syncTable(name: SyncTable) {
  return sqliteTable(
    name,
    {
      id: text("id").primaryKey(),
      record: text("record", { mode: "json" }).notNull(),
      updatedAt: integer("updated_at").notNull(),
      deletedAt: integer("deleted_at"),
      rev: integer("rev").notNull(),
    },
    (table) => [index(`${name}_rev_idx`).on(table.rev)],
  );
}

export const syncTables = Object.fromEntries(
  SYNC_TABLES.map((name) => [name, syncTable(name)]),
) as Record<SyncTable, ReturnType<typeof syncTable>>;

/** Contador global de revisiones y otros valores sueltos del servidor. */
export const serverMeta = sqliteTable("server_meta", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    userAgent: text("user_agent"),
  },
  (table) => [index("sessions_expires_idx").on(table.expiresAt)],
);

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: integer("created_at").notNull(),
  lastSuccessAt: integer("last_success_at"),
});

/** Idempotencia de los avisos: una fila por aviso enviado (ARCHITECTURE §6.5). */
export const notificationLog = sqliteTable(
  "notification_log",
  {
    key: text("key").primaryKey(),
    sentAt: integer("sent_at").notNull(),
    kind: text("kind").notNull(),
    payload: text("payload", { mode: "json" }),
  },
  (table) => [index("notification_log_sent_idx").on(table.sentAt)],
);

/** Avisos pospuestos ("recordar en 10 min"). */
export const snoozes = sqliteTable(
  "snoozes",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    refId: text("ref_id"),
    dueAt: integer("due_at").notNull(),
    payload: text("payload", { mode: "json" }),
  },
  (table) => [index("snoozes_due_idx").on(table.dueAt)],
);

export const clientErrors = sqliteTable(
  "client_errors",
  {
    id: text("id").primaryKey(),
    receivedAt: integer("received_at").notNull(),
    hash: text("hash").notNull(),
    message: text("message").notNull(),
    stack: text("stack"),
    context: text("context", { mode: "json" }),
  },
  (table) => [index("client_errors_received_idx").on(table.receivedAt)],
);

export const loginAttempts = sqliteTable("login_attempts", {
  id: text("id").primaryKey(),
  at: integer("at").notNull(),
  ip: text("ip").notNull(),
  ok: integer("ok").notNull(),
});
