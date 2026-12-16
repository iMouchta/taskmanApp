import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";

import type { Settings } from "@/domain/schemas";
import type { TimeSettings } from "@/domain/time";

import { db } from "../db";
import { SETTINGS_ID } from "../repos/settingsRepo";

/** Los ajustes, en vivo. `undefined` mientras Dexie responde. */
export function useSettings(): Settings | null | undefined {
  return useLiveQuery(async () => {
    const settings = await db().settings.get(SETTINGS_ID);
    return settings && settings.deletedAt === null ? settings : null;
  }, []);
}

/** Solo lo que necesita el dominio para fechas: zona y hora de corte. */
export function useTimeSettings(): TimeSettings | null {
  const settings = useSettings();
  return useMemo(
    () =>
      settings
        ? { timezone: settings.timezone, dayStartHour: settings.dayStartHour }
        : null,
    [settings],
  );
}
