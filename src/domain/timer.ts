/**
 * Temporizador de enfoque — SPEC §11.8.
 *
 * El estado se guarda en IndexedDB para sobrevivir a que Android mate la app,
 * así que aquí solo hay cálculo puro: cuánto queda, cuánto se trabajó de
 * verdad y qué pasa al pausar o reanudar. El "ahora" siempre entra como
 * parámetro.
 */

export type FocusTarget =
  | { kind: "task"; taskId: string }
  | { kind: "habit"; habitId: string };

export type FocusTimer = {
  target: FocusTarget;
  /** Lo que dura la cuenta regresiva. */
  durationMin: number;
  /** Instante en que arrancó (o se reanudó). */
  startedAt: number;
  /** Milisegundos ya acumulados antes de la última reanudación. */
  elapsedBefore: number;
  /** Si está pausado, el instante de la pausa. */
  pausedAt: number | null;
  title: string;
};

export type FocusSnapshot = {
  /** Milisegundos trabajados en total. */
  elapsedMs: number;
  /** Milisegundos que faltan (0 si ya terminó). */
  remainingMs: number;
  /** Minutos trabajados, redondeados al minuto más cercano (mínimo 1 si hubo algo). */
  workedMin: number;
  running: boolean;
  finished: boolean;
  /** 0..1 */
  progress: number;
};

export function startTimer(params: {
  target: FocusTarget;
  durationMin: number;
  title: string;
  now: number;
}): FocusTimer {
  return {
    target: params.target,
    durationMin: Math.max(1, Math.round(params.durationMin)),
    startedAt: params.now,
    elapsedBefore: 0,
    pausedAt: null,
    title: params.title,
  };
}

export function pauseTimer(timer: FocusTimer, now: number): FocusTimer {
  if (timer.pausedAt !== null) return timer;
  return { ...timer, pausedAt: now };
}

export function resumeTimer(timer: FocusTimer, now: number): FocusTimer {
  if (timer.pausedAt === null) return timer;
  return {
    ...timer,
    elapsedBefore: timer.elapsedBefore + (timer.pausedAt - timer.startedAt),
    startedAt: now,
    pausedAt: null,
  };
}

export function snapshot(timer: FocusTimer, now: number): FocusSnapshot {
  const reference = timer.pausedAt ?? now;
  const elapsedMs = Math.max(0, timer.elapsedBefore + (reference - timer.startedAt));
  const totalMs = timer.durationMin * 60_000;
  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const minutes = elapsedMs / 60_000;

  return {
    elapsedMs,
    remainingMs,
    workedMin: minutes > 0 ? Math.max(1, Math.round(minutes)) : 0,
    running: timer.pausedAt === null && remainingMs > 0,
    finished: remainingMs === 0,
    progress: totalMs === 0 ? 1 : Math.min(1, elapsedMs / totalMs),
  };
}

/** "12:34" para la cuenta regresiva. */
export function formatRemaining(remainingMs: number): string {
  const total = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
