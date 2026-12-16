/**
 * Migraciones del servidor, en orden. Se aplican al arrancar (ARCHITECTURE §6.3).
 *
 * Son SQL plano y versionado: añadir una migración es añadir una entrada al
 * final de esta lista, nunca editar una ya aplicada.
 */
export type Migration = { name: string; sql: string };

export const MIGRATIONS: Migration[] = [
  {
    name: "0001_sync_tables",
    sql: `
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS settings_rev_idx ON settings (rev);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS categories_rev_idx ON categories (rev);
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS routines_rev_idx ON routines (rev);
CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS habits_rev_idx ON habits (rev);
CREATE TABLE IF NOT EXISTS habit_logs (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS habit_logs_rev_idx ON habit_logs (rev);
CREATE TABLE IF NOT EXISTS rest_days (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rest_days_rev_idx ON rest_days (rev);
CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rewards_rev_idx ON rewards (rev);
CREATE TABLE IF NOT EXISTS reward_ledger (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reward_ledger_rev_idx ON reward_ledger (rev);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tasks_rev_idx ON tasks (rev);
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS accounts_rev_idx ON accounts (rev);
CREATE TABLE IF NOT EXISTS finance_categories (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS finance_categories_rev_idx ON finance_categories (rev);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS transactions_rev_idx ON transactions (rev);
`,
  },
  {
    name: "0002_server_tables",
    sql: `
CREATE TABLE IF NOT EXISTS server_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_success_at INTEGER
);

CREATE TABLE IF NOT EXISTS notification_log (
  key TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT
);
CREATE INDEX IF NOT EXISTS notification_log_sent_idx ON notification_log (sent_at);

CREATE TABLE IF NOT EXISTS snoozes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ref_id TEXT,
  due_at INTEGER NOT NULL,
  payload TEXT
);
CREATE INDEX IF NOT EXISTS snoozes_due_idx ON snoozes (due_at);

CREATE TABLE IF NOT EXISTS client_errors (
  id TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL,
  hash TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT,
  context TEXT
);
CREATE INDEX IF NOT EXISTS client_errors_received_idx ON client_errors (received_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  ip TEXT NOT NULL,
  ok INTEGER NOT NULL
);
`,
  },
];
