import { useMemo, useSyncExternalStore } from "react";

import type { LogicalDate, TimeSettings } from "@/domain/time";

import { dayStore, nowStore } from "../clock";

/**
 * Fecha lógica actual. Cambia sola al cruzar la hora de corte y al volver la
 * app a primer plano, sin recargar (SPEC §2.3).
 */
export function useToday(settings: TimeSettings | null): LogicalDate | null {
  const timezone = settings?.timezone;
  const dayStartHour = settings?.dayStartHour;

  const store = useMemo(
    () =>
      timezone !== undefined && dayStartHour !== undefined
        ? dayStore({ timezone, dayStartHour })
        : null,
    [timezone, dayStartHour],
  );

  const subscribe = useMemo(() => store?.subscribe ?? (() => () => {}), [store]);
  const snapshot = useMemo(() => store?.snapshot ?? (() => null), [store]);

  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Instante actual, refrescado cada minuto (cabeceras, "faltan 10 min"). */
export function useNow(intervalMs = 60_000): number {
  const store = useMemo(() => nowStore(intervalMs), [intervalMs]);
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}
