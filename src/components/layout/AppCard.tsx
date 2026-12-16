import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui";
import {
  canInstall,
  isInstalled,
  onInstallAvailability,
  promptInstall,
} from "@/pwa/install";
import {
  requestBackgroundSync,
  requestPersistentStorage,
  serviceWorkerEnabled,
  storageEstimate,
} from "@/pwa/register";

/** Ajustes de "app nativa" (ARCHITECTURE §7.3): instalar, espacio, offline. */
export function AppCard() {
  // Dos señales del navegador leídas como stores externos: nada de setState
  // dentro de un efecto.
  const installable = useSyncExternalStore(
    onInstallAvailability,
    canInstall,
    () => false,
  );
  const installed = useSyncExternalStore(subscribeToInstalled, isInstalled, () => false);

  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void storageEstimate().then(setStorage);
  }, []);

  const install = async () => {
    const outcome = await promptInstall();
    setMessage(
      outcome === "accepted"
        ? "Instalada. Ábrela desde el ícono de la pantalla de inicio."
        : outcome === "dismissed"
          ? "Puedes instalarla más tarde desde aquí."
          : "Tu navegador no ofrece la instalación ahora mismo. En Chrome: menú → Instalar app.",
    );
  };

  const persist = async () => {
    const ok = await requestPersistentStorage();
    setPersisted(ok);
    setMessage(
      ok
        ? "Android ya no borrará tus datos para liberar espacio."
        : "El navegador no concedió el almacenamiento persistente. Vuelve a intentarlo tras instalarla.",
    );
    void requestBackgroundSync();
  };

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">La app</h2>

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {installed
          ? "Instalada en este dispositivo."
          : "Instálala para abrirla a pantalla completa y usarla sin conexión."}
        {storage &&
          ` Ocupa ${formatBytes(storage.usage)} de ${formatBytes(storage.quota)} disponibles.`}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {!installed && (
          <Button variant="outline" size="sm" disabled={!installable} onClick={() => void install()}>
            Instalar
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => void persist()}>
          {persisted ? "Datos protegidos" : "Proteger mis datos"}
        </Button>
      </div>

      {!serviceWorkerEnabled() && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          En desarrollo el modo offline está apagado. Arranca con{" "}
          <code className="text-foreground/80">VITE_ENABLE_SW=1</code> para probarlo.
        </p>
      )}

      {message && <p className="mt-3 text-[11px] text-muted-foreground">{message}</p>}
    </section>
  );
}

/** `appinstalled` es lo único que cambia si está instalada durante la sesión. */
function subscribeToInstalled(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("appinstalled", listener);
  return () => window.removeEventListener("appinstalled", listener);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
