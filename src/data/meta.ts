import type { FluxDatabase } from "./db";

/** Claves de la tabla `meta` (ARCHITECTURE §4.3). */
export const META_KEYS = {
  clientId: "clientId",
  lastRev: "lastRev",
  lastSyncAt: "lastSyncAt",
  lastSyncError: "lastSyncError",
  focusTimer: "focusTimer",
  seededAt: "seededAt",
  /** Última semana cerrada (grants aplicados), para no repetir el cierre. */
  lastClosedWeek: "lastClosedWeek",
  /** Resumen del último cierre, pendiente de mostrar al abrir la app. */
  pendingCloseSummary: "pendingCloseSummary",
  /** Errores del cliente aún sin enviar. */
  errorQueue: "errorQueue",
  /** Lo último que supimos de la sesión, para arrancar offline. */
  session: "session",
} as const;

export type MetaKey = (typeof META_KEYS)[keyof typeof META_KEYS];

export async function getMeta<T>(
  database: FluxDatabase,
  key: MetaKey,
  fallback: T,
): Promise<T> {
  const row = await database.meta.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setMeta(
  database: FluxDatabase,
  key: MetaKey,
  value: unknown,
): Promise<void> {
  await database.meta.put({ key, value });
}

/** Identificador de este dispositivo; se crea una vez y no cambia. */
export async function clientId(database: FluxDatabase, create: () => string): Promise<string> {
  const existing = await getMeta<string | null>(database, META_KEYS.clientId, null);
  if (existing) return existing;
  const next = create();
  await setMeta(database, META_KEYS.clientId, next);
  return next;
}
