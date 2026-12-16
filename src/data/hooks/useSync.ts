import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";

import { db } from "../db";
import { META_KEYS } from "../meta";
import { onSyncState, requestSync, syncState } from "../syncScheduler";
import type { SyncState } from "../sync";

export type SyncStatus = {
  state: SyncState;
  /** Cambios locales aún sin enviar. */
  pending: number;
  lastSyncAt: number | null;
  lastSyncError: string | null;
};

function subscribe(listener: () => void): () => void {
  return onSyncState(() => listener());
}

/** Estado del motor de sync (ARCHITECTURE §5.4). */
export function useSyncStatus(): SyncStatus | undefined {
  const state = useSyncExternalStore(
    subscribe,
    () => syncState(),
    () => "idle" as SyncState,
  );

  const stored = useLiveQuery(async () => {
    const database = db();
    const [pending, lastSyncAt, lastSyncError] = await Promise.all([
      database.outbox.count(),
      database.meta.get(META_KEYS.lastSyncAt),
      database.meta.get(META_KEYS.lastSyncError),
    ]);
    return {
      pending,
      lastSyncAt: (lastSyncAt?.value as number | undefined) ?? null,
      lastSyncError: (lastSyncError?.value as string | undefined) ?? null,
    };
  }, []);

  if (stored === undefined) return undefined;
  return { state, ...stored };
}

export { requestSync };
