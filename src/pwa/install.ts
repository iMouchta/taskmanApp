/**
 * Prompt de instalación propio (ARCHITECTURE §7.3).
 *
 * Chrome dispara `beforeinstallprompt` una sola vez y hay que guardarlo para
 * usarlo cuando la persona toque el botón, no al abrir la app.
 */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

export function startInstallWatcher(): () => void {
  if (typeof window === "undefined") return () => {};

  const onPrompt = (event: Event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    for (const listener of listeners) listener(true);
  };
  const onInstalled = () => {
    deferred = null;
    for (const listener of listeners) listener(false);
  };

  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);

  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function onInstallAvailability(listener: (available: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canInstall(): boolean {
  return deferred !== null;
}

export function isInstalled(): boolean {
  if (typeof window === "undefined") return false;
  // `matchMedia` no existe en todos los entornos (jsdom, por ejemplo).
  const standalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  return standalone || (window.navigator as { standalone?: boolean }).standalone === true;
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  await deferred.prompt();
  const choice = await deferred.userChoice;
  deferred = null;
  for (const listener of listeners) listener(false);
  return choice.outcome;
}
