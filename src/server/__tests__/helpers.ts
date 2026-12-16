import { createDatabase, setDatabase, type FluxServerDb } from "../db";
import { resetEnv } from "../env";
import { resetRateLimit } from "../auth";

/** Base en memoria con las migraciones aplicadas. */
export function freshServerDatabase(): FluxServerDb {
  const database = createDatabase(":memory:");
  setDatabase(database);
  return database;
}

export function closeServerDatabase(database: FluxServerDb): void {
  database.$client.close();
  setDatabase(null);
}

/** Entorno de pruebas: directorio temporal, sin contraseña configurada. */
export function testEnv(overrides: Record<string, string> = {}): void {
  resetEnv();
  resetRateLimit();
  process.env.FLUX_DATA_DIR = "/tmp/flux-test";
  process.env.NODE_ENV = "test";
  process.env.FLUX_PASSWORD_HASH = "";
  process.env.FLUX_PUBLIC_ORIGIN = "";
  process.env.FLUX_SESSION_DAYS = "90";
  for (const [key, value] of Object.entries(overrides)) process.env[key] = value;
}
