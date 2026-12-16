import { useLiveQuery } from "dexie-react-hooks";

import type { FocusTimer } from "@/domain/timer";

import { db } from "../db";
import { META_KEYS } from "../meta";

/** Temporizador en curso, tal como quedó guardado (SPEC §11.8). */
export function useFocusTimer(): FocusTimer | null | undefined {
  return useLiveQuery(async () => {
    const row = await db().meta.get(META_KEYS.focusTimer);
    return (row?.value as FocusTimer | null | undefined) ?? null;
  }, []);
}
