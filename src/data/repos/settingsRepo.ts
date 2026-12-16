import { defaultSettings, type Settings } from "@/domain/schemas";

import { get, type RepoContext, write } from "./base";

export const SETTINGS_ID = "settings";

/** Los ajustes son una sola fila (ARCHITECTURE §4.2). */
export function read(context?: RepoContext): Promise<Settings | null> {
  return get<Settings>("settings", SETTINGS_ID, context);
}

/** Crea la fila si no existe; si existe, la devuelve tal cual. */
export async function ensure(timezone: string, context?: RepoContext): Promise<Settings> {
  const existing = await read(context);
  if (existing) return existing;
  const now = context?.now ?? Date.now();
  return write<Settings>("settings", defaultSettings(now, timezone), context);
}

export async function update(
  changes: Partial<Omit<Settings, "id" | "createdAt" | "deletedAt">>,
  context?: RepoContext,
): Promise<Settings | null> {
  const current = await read(context);
  if (!current) return null;
  return write<Settings>("settings", { ...current, ...changes }, context);
}

/** Cambia una ranura de notificaciones sin reescribir el resto. */
export async function updateNotifications(
  changes: Partial<Settings["notifications"]>,
  context?: RepoContext,
): Promise<Settings | null> {
  const current = await read(context);
  if (!current) return null;
  return write<Settings>(
    "settings",
    { ...current, notifications: { ...current.notifications, ...changes } },
    context,
  );
}

export async function finishOnboarding(context?: RepoContext): Promise<Settings | null> {
  const now = context?.now ?? Date.now();
  return update({ onboardingDoneAt: now }, { ...context, now });
}
