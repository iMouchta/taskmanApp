/**
 * Registro del service worker y flujo de actualización (ARCHITECTURE §7.2).
 *
 * Solo en producción, o con `VITE_ENABLE_SW=1` para probarlo en desarrollo.
 * Cuando hay una versión nueva esperando, la app avisa con un toast y, al
 * aceptar, le dice al worker que tome el control y recarga.
 */
export type UpdatePrompt = (activate: () => void) => void;

const SW_URL = "/sw.js";
export const OUTBOX_SYNC_TAG = "flux-outbox";

export function serviceWorkerEnabled(): boolean {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  if (import.meta.env.PROD) return true;
  return import.meta.env.VITE_ENABLE_SW === "1";
}

export async function registerServiceWorker(options: {
  onUpdate: UpdatePrompt;
  onSyncMessage?: () => void;
}): Promise<ServiceWorkerRegistration | null> {
  if (!serviceWorkerEnabled()) return null;

  // Sin controlador es la primera visita: el worker tomará el control al
  // activarse (`clients.claim`) y eso dispara `controllerchange`. Recargar ahí
  // cortaría en seco lo que la app esté haciendo — por ejemplo, la siembra
  // inicial de la base (D-051). Solo se recarga cuando llega una versión nueva.
  const hadController = navigator.serviceWorker.controller !== null;

  try {
    const registration = await navigator.serviceWorker.register(SW_URL, { scope: "/" });

    if (options.onSyncMessage) {
      navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
        const data = event.data as { type?: string } | null;
        if (data?.type === "FLUX_SYNC") options.onSyncMessage?.();
      });
    }

    // Ya hay una versión esperando de una visita anterior.
    if (registration.waiting) promptUpdate(registration.waiting, options.onUpdate);

    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        // Sin controlador es la primera instalación: no hay nada que avisar.
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          promptUpdate(installing, options.onUpdate);
        }
      });
    });

    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController && !updateAccepted) return; // primera instalación
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });

    return registration;
  } catch (error) {
    console.error("[flux] no se pudo registrar el service worker", error);
    return null;
  }
}

/** Se vuelve `true` cuando la persona acepta actualizar: entonces sí se recarga. */
let updateAccepted = false;

function promptUpdate(worker: ServiceWorker, onUpdate: UpdatePrompt): void {
  onUpdate(() => {
    updateAccepted = true;
    worker.postMessage({ type: "SKIP_WAITING" });
  });
}

/** Pide a Android que no borre IndexedDB al quedarse sin espacio. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}

/** Registra una Background Sync para empujar el outbox al volver la red. */
export async function requestBackgroundSync(): Promise<boolean> {
  if (!serviceWorkerEnabled()) return false;
  try {
    const registration = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (!registration.sync) return false;
    await registration.sync.register(OUTBOX_SYNC_TAG);
    return true;
  } catch {
    return false;
  }
}
