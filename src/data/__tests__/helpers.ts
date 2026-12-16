// `indexedDB` global lo registran los setup de Vitest (`tests/setup-node.ts` y
// `tests/setup-ui.ts`): Dexie necesita la API global para `liveQuery`, y la
// captura al importarse, antes que cualquier módulo de test.
import { FluxDatabase, setDatabase } from "../db";
import type { RepoContext } from "../repos/base";

let counter = 0;

/**
 * Base de datos nueva para cada test, con un nombre propio.
 * También la fija como instancia global para que los hooks y los repos sin
 * contexto explícito hablen con ella.
 */
export function freshDatabase(): FluxDatabase {
  counter += 1;
  const database = new FluxDatabase(`flux-test-${counter}`);
  setDatabase(database);
  return database;
}

export async function closeDatabase(database: FluxDatabase): Promise<void> {
  database.close();
  setDatabase(null);
}

/** Contexto con reloj fijo: los tests nunca dependen de la hora real. */
export function context(database: FluxDatabase, now: number): RepoContext {
  return { database, now };
}

export const TZ = "America/La_Paz";
export const T0 = Date.UTC(2026, 11, 2, 15, 0, 0); // miércoles 2026-12-02, 11:00 local
