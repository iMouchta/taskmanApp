/**
 * Logger del servidor (ARCHITECTURE §6.7): JSON lines a consola y a
 * `FLUX_DATA_DIR/logs/app.log`, con rotación por tamaño (5 MB × 5).
 */
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";

import { env } from "./env";

export type LogLevel = "debug" | "info" | "warn" | "error";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 5;

function logPath(): string {
  return join(env().FLUX_DATA_DIR, "logs", "app.log");
}

function rotate(path: string): void {
  try {
    if (!existsSync(path) || statSync(path).size < MAX_BYTES) return;
    const oldest = `${path}.${MAX_FILES}`;
    if (existsSync(oldest)) unlinkSync(oldest);
    for (let index = MAX_FILES - 1; index >= 1; index -= 1) {
      const from = `${path}.${index}`;
      if (existsSync(from)) renameSync(from, `${path}.${index + 1}`);
    }
    renameSync(path, `${path}.1`);
  } catch {
    // Un fallo rotando no puede tumbar una petición.
  }
}

function write(level: LogLevel, msg: string, context?: Record<string, unknown>): void {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), context: context ?? {} });

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  try {
    const path = logPath();
    mkdirSync(dirname(path), { recursive: true });
    rotate(path);
    appendFileSync(path, `${line}\n`, "utf8");
  } catch {
    // Sin disco, al menos queda la consola.
  }
}

export const log = {
  debug: (msg: string, context?: Record<string, unknown>) => write("debug", msg, context),
  info: (msg: string, context?: Record<string, unknown>) => write("info", msg, context),
  warn: (msg: string, context?: Record<string, unknown>) => write("warn", msg, context),
  error: (msg: string, context?: Record<string, unknown>) => write("error", msg, context),
};
