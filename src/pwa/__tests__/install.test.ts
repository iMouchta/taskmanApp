import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  canInstall,
  isInstalled,
  onInstallAvailability,
  promptInstall,
  startInstallWatcher,
  type InstallPromptEvent,
} from "../install";

let stop: () => void = () => {};

function fireBeforeInstallPrompt(outcome: "accepted" | "dismissed" = "accepted") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as InstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(event, "userChoice", { value: Promise.resolve({ outcome }) });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  stop = startInstallWatcher();
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

describe("prompt de instalación (ARCHITECTURE §7.3)", () => {
  it("guarda el evento del navegador en vez de mostrarlo al abrir", () => {
    expect(canInstall()).toBe(false);

    const event = fireBeforeInstallPrompt();
    expect(event.defaultPrevented).toBe(true);
    expect(canInstall()).toBe(true);
  });

  it("avisa a quien escuche cuando la instalación está disponible", () => {
    const listener = vi.fn();
    const unsubscribe = onInstallAvailability(listener);

    fireBeforeInstallPrompt();
    expect(listener).toHaveBeenCalledWith(true);

    window.dispatchEvent(new Event("appinstalled"));
    expect(listener).toHaveBeenLastCalledWith(false);
    unsubscribe();
  });

  it("al tocar el botón lanza el prompt guardado y lo consume", async () => {
    const event = fireBeforeInstallPrompt("accepted");

    expect(await promptInstall()).toBe("accepted");
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(canInstall()).toBe(false);

    // Sin evento guardado, la UI explica cómo instalar a mano.
    expect(await promptInstall()).toBe("unavailable");
  });

  it("detecta si ya está instalada por el modo de pantalla", () => {
    // jsdom no trae matchMedia: se simula, como haría Chrome en standalone.
    const matchMedia = vi.fn().mockReturnValue({ matches: true } as MediaQueryList);
    Object.defineProperty(window, "matchMedia", { value: matchMedia, configurable: true });
    expect(isInstalled()).toBe(true);

    matchMedia.mockReturnValue({ matches: false } as MediaQueryList);
    expect(isInstalled()).toBe(false);

    // Sin matchMedia tampoco se rompe.
    Reflect.deleteProperty(window, "matchMedia");
    expect(isInstalled()).toBe(false);
  });
});
