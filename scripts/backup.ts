/**
 * Respaldo de la base SQLite (ARCHITECTURE §6.3).
 * Usa la API de backup de SQLite y conserva los últimos 14 archivos.
 */
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";

import Database from "better-sqlite3";

import { logicalDate } from "../src/domain/time";
import { env } from "../src/server/env";

const KEEP = 14;

const directory = env().FLUX_DATA_DIR;
const source = join(directory, "flux.db");
const backupsDir = join(directory, "backups");
mkdirSync(backupsDir, { recursive: true });

// Fecha lógica del servidor (SPEC §2.3): nunca `toISOString().slice(0, 10)`.
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
const stamp = logicalDate(Date.now(), timezone, 0);
const target = join(backupsDir, `flux-${stamp}.db`);

const database = new Database(source, { readonly: true });
await database.backup(target);
database.close();

const files = readdirSync(backupsDir)
  .filter((name) => name.startsWith("flux-") && name.endsWith(".db"))
  .map((name) => ({ name, at: statSync(join(backupsDir, name)).mtimeMs }))
  .sort((a, b) => b.at - a.at);

for (const file of files.slice(KEEP)) {
  unlinkSync(join(backupsDir, file.name));
}

console.log(`Respaldo en ${target} · se conservan ${Math.min(files.length, KEEP)}`);
