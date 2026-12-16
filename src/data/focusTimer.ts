/**
 * Temporizador de enfoque persistido (SPEC §11.8).
 *
 * El estado vive en `meta.focusTimer`, así que sobrevive a que Android mate la
 * app: al volver, se recalcula desde los instantes guardados.
 */
import {
  pauseTimer,
  resumeTimer,
  startTimer,
  type FocusTarget,
  type FocusTimer,
} from "@/domain/timer";

import { db } from "./db";
import { getMeta, META_KEYS, setMeta } from "./meta";
import type { RepoContext } from "./repos/base";

export async function readFocusTimer(context?: RepoContext): Promise<FocusTimer | null> {
  const database = context?.database ?? db();
  return getMeta<FocusTimer | null>(database, META_KEYS.focusTimer, null);
}

async function save(timer: FocusTimer | null, context?: RepoContext): Promise<void> {
  const database = context?.database ?? db();
  await setMeta(database, META_KEYS.focusTimer, timer);
}

export async function startFocus(
  params: { target: FocusTarget; durationMin: number; title: string; now?: number },
  context?: RepoContext,
): Promise<FocusTimer> {
  const timer = startTimer({
    target: params.target,
    durationMin: params.durationMin,
    title: params.title,
    now: params.now ?? context?.now ?? Date.now(),
  });
  await save(timer, context);
  return timer;
}

export async function pauseFocus(now?: number, context?: RepoContext): Promise<FocusTimer | null> {
  const current = await readFocusTimer(context);
  if (!current) return null;
  const next = pauseTimer(current, now ?? context?.now ?? Date.now());
  await save(next, context);
  return next;
}

export async function resumeFocus(now?: number, context?: RepoContext): Promise<FocusTimer | null> {
  const current = await readFocusTimer(context);
  if (!current) return null;
  const next = resumeTimer(current, now ?? context?.now ?? Date.now());
  await save(next, context);
  return next;
}

export async function clearFocus(context?: RepoContext): Promise<void> {
  await save(null, context);
}
