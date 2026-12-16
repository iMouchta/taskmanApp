/**
 * Reloj observable del cliente.
 *
 * El dominio nunca lee el reloj; esta es la única pieza que lo hace, y lo
 * publica como un *store* externo para que los componentes lo consuman con
 * `useSyncExternalStore` (fuera del render, sin efectos que llamen a setState).
 */
import { endOfLogicalDay, today as todayOf, type LogicalDate, type TimeSettings } from "@/domain/time";

type Listener = () => void;

type DayStore = {
  subscribe: (listener: Listener) => () => void;
  snapshot: () => LogicalDate;
};

const stores = new Map<string, DayStore>();

/**
 * Store de la fecha lógica para unos ajustes dados. Se reprograma justo después
 * del final del día lógico y al volver la app a primer plano.
 */
export function dayStore(settings: TimeSettings): DayStore {
  const key = `${settings.timezone}|${settings.dayStartHour}`;
  const existing = stores.get(key);
  if (existing) return existing;

  let current = todayOf(Date.now(), settings);
  const listeners = new Set<Listener>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const notify = () => {
    const next = todayOf(Date.now(), settings);
    if (next !== current) {
      current = next;
      for (const listener of listeners) listener();
    }
    schedule();
  };

  const schedule = () => {
    if (timer !== null) clearTimeout(timer);
    if (listeners.size === 0) {
      timer = null;
      return;
    }
    // +1 s de margen: al despertar ya estamos dentro del día siguiente.
    const wait = Math.max(1000, endOfLogicalDay(current, settings) - Date.now() + 1000);
    timer = setTimeout(notify, wait);
  };

  const onVisible = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") notify();
  };

  const store: DayStore = {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        if (typeof document !== "undefined") {
          document.addEventListener("visibilitychange", onVisible);
        }
        schedule();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          if (timer !== null) clearTimeout(timer);
          timer = null;
          if (typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", onVisible);
          }
        }
      };
    },
    snapshot: () => current,
  };

  stores.set(key, store);
  return store;
}

export type NowStore = {
  subscribe: (listener: Listener) => () => void;
  snapshot: () => number;
};

/** Store del instante actual, con la cadencia que pida quien lo consuma. */
export function nowStore(intervalMs: number): NowStore {
  const listeners = new Set<Listener>();
  let current = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        timer = setInterval(() => {
          current = Date.now();
          for (const each of listeners) each();
        }, intervalMs);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer !== null) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    snapshot: () => current,
  };
}

/** Solo para los tests: olvida los stores creados. */
export function resetClockStores(): void {
  stores.clear();
}
