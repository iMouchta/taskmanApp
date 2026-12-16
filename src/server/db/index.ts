/**
 * Conexión SQLite del servidor (ARCHITECTURE §6.3).
 *
 * Una sola instancia por proceso, con WAL y las migraciones aplicadas al
 * arrancar. Los tests usan `createDatabase(":memory:")`.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { env } from "../env";
import { MIGRATIONS } from "./migrations";
import * as schema from "./schema";

export type FluxServerDb = BetterSQLite3Database<typeof schema> & {
  $client: Database.Database;
};

export function createDatabase(file: string): FluxServerDb {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const database = drizzle(sqlite, { schema }) as FluxServerDb;
  migrate(sqlite);
  return database;
}

/** Migraciones propias: una tabla de control y SQL versionado en el repo. */
export function migrate(sqlite: Database.Database): void {
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
  );
  const applied = new Set(
    sqlite
      .prepare("SELECT name FROM migrations")
      .all()
      .map((row) => (row as { name: string }).name),
  );

  const insert = sqlite.prepare("INSERT INTO migrations (name, applied_at) VALUES (?, ?)");
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    sqlite.transaction(() => {
      sqlite.exec(migration.sql);
      insert.run(migration.name, Date.now());
    })();
  }
}

let instance: FluxServerDb | null = null;

/** La base del proceso; se crea la primera vez que se pide. */
export function db(): FluxServerDb {
  if (instance) return instance;
  const directory = env().FLUX_DATA_DIR;
  mkdirSync(directory, { recursive: true });
  instance = createDatabase(join(directory, "flux.db"));
  return instance;
}

export function setDatabase(next: FluxServerDb | null): void {
  instance = next;
}

export { schema };
