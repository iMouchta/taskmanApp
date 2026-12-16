import { useLiveQuery } from "dexie-react-hooks";

import { db } from "../db";
import { META_KEYS } from "../meta";
import type { SessionInfo } from "../session";

/** Lo último que se supo de la sesión; sirve también sin red. */
export function useSession(): SessionInfo | undefined {
  return useLiveQuery(async () => {
    const row = await db().meta.get(META_KEYS.session);
    return (
      (row?.value as SessionInfo | undefined) ?? {
        authenticated: false,
        expiresAt: null,
        checkedAt: null,
      }
    );
  }, []);
}
