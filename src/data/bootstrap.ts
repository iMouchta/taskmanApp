/**
 * Arranque de datos del cliente.
 *
 * La app nunca espera a la red (CLAUDE.md regla 6): al abrir, si la base está
 * vacía se siembra lo mínimo y se sigue. El fixture de desarrollo solo se
 * genera en `dev`, para no inventar historia en el teléfono.
 */
import { useEffect, useRef } from "react";

import { logicalDate } from "@/domain/time";

import { flushErrorQueue } from "@/lib/report-error";

import { db } from "./db";
import { settingsRepo } from "./repos";
import { seedDevFixture, seedIfEmpty } from "./seed";
import { checkSession } from "./session";
import { startSyncScheduler } from "./syncScheduler";

export type BootstrapOptions = {
  timezone?: string;
  /** Genera 120 días de historia si no hay ninguna (solo en desarrollo). */
  withDevFixture?: boolean;
};

export async function bootstrap(options: BootstrapOptions = {}): Promise<void> {
  const timezone =
    options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "America/La_Paz";

  const { settings } = await seedIfEmpty({ timezone });

  if (!options.withDevFixture) return;

  const database = db();
  const hasHistory = (await database.habit_logs.count()) > 0;
  if (hasHistory) return;

  const now = Date.now();
  await seedDevFixture({
    today: logicalDate(now, settings.timezone, settings.dayStartHour),
    settings,
    now,
  });
}

/** Lo que necesita la red: sesión, sync y errores en cola. */
async function connect(): Promise<void> {
  await checkSession();
  startSyncScheduler();
  await flushErrorQueue();
}

/** Siembra una sola vez por carga de la app. */
export function useBootstrap(options: BootstrapOptions = {}): void {
  const started = useRef(false);
  const withDevFixture = options.withDevFixture ?? import.meta.env.DEV;
  const timezone = options.timezone;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void bootstrap({ timezone, withDevFixture })
      .then(connect)
      .catch((error: unknown) => {
        console.error("[flux] no se pudo preparar la base local", error);
      });
  }, [timezone, withDevFixture]);
}

/** Vacía la base local (Ajustes → "Borrar datos locales"). */
export async function resetLocalData(): Promise<void> {
  const database = db();
  await database.delete();
  await database.open();
  await settingsRepo.ensure(Intl.DateTimeFormat().resolvedOptions().timeZone);
}
