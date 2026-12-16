/**
 * Enchufa la PWA a la app (ARCHITECTURE §7.2 y §7.3): registra el service
 * worker, avisa de una versión nueva, escucha el Background Sync y vigila el
 * prompt de instalación.
 */
import { useEffect } from "react";

import { toast } from "@/components/ui";
import { requestSync } from "@/data/syncScheduler";

import { startInstallWatcher } from "./install";
import { registerServiceWorker } from "./register";

export function usePwa(): void {
  useEffect(() => {
    const stopWatcher = startInstallWatcher();

    void registerServiceWorker({
      onUpdate: (activate) => {
        toast("Nueva versión disponible", {
          description: "Actualiza para usarla.",
          duration: Infinity,
          action: { label: "Actualizar", onClick: activate },
        });
      },
      onSyncMessage: () => requestSync(),
    });

    return stopWatcher;
  }, []);
}
