/**
 * Disparadores de la sincronización (ARCHITECTURE §5.3).
 *
 * Al abrir la app, al volver la conexión, al volver a primer plano, 2 s después
 * de la última escritura y cada 60 s mientras la app está visible. Los errores
 * se reintentan con backoff exponencial (2 s → 5 min).
 */
import { syncNow, nextBackoff, type SyncOutcome, type SyncState } from "./sync";

const WRITE_DEBOUNCE_MS = 2_000;
const FOREGROUND_INTERVAL_MS = 60_000;

type Listener = (state: SyncState) => void;

let started = false;
let state: SyncState = "idle";
let backoff = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let interval: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<Listener>();

function emit(next: SyncState): void {
  state = next;
  for (const listener of listeners) listener(next);
}

export function syncState(): SyncState {
  return state;
}

export function onSyncState(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function run(): Promise<SyncOutcome> {
  emit("syncing");
  const outcome = await syncNow();
  emit(outcome.state);

  if (outcome.state === "error" || outcome.state === "offline") {
    backoff = nextBackoff(backoff);
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void run(), backoff);
  } else if (outcome.state === "idle") {
    backoff = 0;
  }
  // `unauthorized` pausa la sync: la reanuda un inicio de sesión.

  return outcome;
}

/** Pide una sync ya, sin esperar al debounce (al abrir, al volver online…). */
export function requestSync(): void {
  if (state === "unauthorized") return;
  void run();
}

/** Tras escribir: agrupa ráfagas de cambios en una sola sync. */
export function requestSyncAfterWrite(): void {
  // Sin scheduler arrancado (tests, SSR) no hay nada que disparar.
  if (!started) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    requestSync();
  }, WRITE_DEBOUNCE_MS);
}

/** Tras iniciar sesión: limpia la pausa y vuelve a intentar. */
export function resumeSync(): void {
  backoff = 0;
  emit("idle");
  requestSync();
}

export function startSyncScheduler(): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;

  const onOnline = () => requestSync();
  const onVisible = () => {
    if (document.visibilityState === "visible") requestSync();
  };

  window.addEventListener("online", onOnline);
  window.addEventListener("offline", () => emit("offline"));
  document.addEventListener("visibilitychange", onVisible);
  interval = setInterval(() => {
    if (document.visibilityState === "visible") requestSync();
  }, FOREGROUND_INTERVAL_MS);

  requestSync();

  return () => {
    started = false;
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    if (interval) clearInterval(interval);
    if (debounceTimer) clearTimeout(debounceTimer);
    if (retryTimer) clearTimeout(retryTimer);
  };
}

/** Solo para los tests. */
export function resetSyncScheduler(): void {
  started = false;
  state = "idle";
  backoff = 0;
  listeners.clear();
  if (interval) clearInterval(interval);
  if (debounceTimer) clearTimeout(debounceTimer);
  if (retryTimer) clearTimeout(retryTimer);
  interval = null;
  debounceTimer = null;
  retryTimer = null;
}
