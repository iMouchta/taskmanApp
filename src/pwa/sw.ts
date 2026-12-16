/**
 * Service worker de Flux (ARCHITECTURE §7.2).
 *
 * Se compila con esbuild en `scripts/build-sw.ts`, que inyecta la versión y la
 * lista de precache. Reglas:
 *   navegaciones → red con 3 s de margen, si no el shell cacheado
 *   /assets/* y fuentes → caché primero (llevan hash)
 *   /api/* → siempre red (del offline se encarga el motor de sync)
 */
/// <reference lib="webworker" />

declare const self: ServiceWorkerGlobalScope;

/** Lo reemplaza `scripts/build-sw.ts` en tiempo de build. */
declare const __FLUX_VERSION__: string;
declare const __FLUX_PRECACHE__: string[];

const VERSION = __FLUX_VERSION__;
const PRECACHE = __FLUX_PRECACHE__;
const SHELL_CACHE = `flux-shell-${VERSION}`;
const ASSET_CACHE = `flux-assets-${VERSION}`;
const SHELL_URL = "/";
const NAVIGATION_TIMEOUT_MS = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Si un recurso falla, el resto se guarda igual: nunca bloquear la instalación.
      await Promise.allSettled(PRECACHE.map((url) => cache.add(url)));
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("flux-") && key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // siempre red

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (isImmutable(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

/** Red primero con tiempo límite; si no llega, el shell de la caché. */
async function handleNavigation(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);

  try {
    const response = await withTimeout(fetch(request), NAVIGATION_TIMEOUT_MS);
    if (response.ok) void cache.put(SHELL_URL, response.clone());
    return response;
  } catch {
    const cached = (await cache.match(SHELL_URL)) ?? (await cache.match(request));
    if (cached) return cached;
    return new Response(OFFLINE_HTML, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
}

async function cacheFirst(request: Request): Promise<Response> {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) void cache.put(request, response.clone());
  return response;
}

function isImmutable(pathname: string): boolean {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/icons/") ||
    /\.(?:woff2?|png|svg|webp|css|js)$/u.test(pathname)
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Background Sync: empujar el outbox cuando vuelve la conexión                */
/* -------------------------------------------------------------------------- */

export const SYNC_TAG = "flux-outbox";

self.addEventListener("sync", (event) => {
  const syncEvent = event as ExtendableEvent & { tag?: string };
  if (syncEvent.tag !== SYNC_TAG) return;
  syncEvent.waitUntil(pushOutbox());
});

/**
 * El SW solo empuja: avisa a las pestañas abiertas y, si no hay ninguna, no
 * insiste (la app sincroniza al abrirse). Así el worker no duplica la lógica
 * de Dexie ni compite con la app por la misma base.
 */
async function pushOutbox(): Promise<void> {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: "FLUX_SYNC" });
}

/* -------------------------------------------------------------------------- */
/* Notificaciones (SPEC §9)                                                    */
/* -------------------------------------------------------------------------- */

type PushPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
  actions?: Array<{ action: string; title: string }>;
  data?: Record<string, unknown>;
};

self.addEventListener("push", (event) => {
  const payload = readPayload(event);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      lang: "es",
      data: { ...payload.data, url: payload.url, payload },
      actions: payload.actions ?? [],
      // Vibración corta: avisa sin sobresaltar.
      vibrate: [12, 60, 12],
    } as NotificationOptions),
  );
});

function readPayload(event: PushEvent): PushPayload {
  try {
    const data = event.data?.json() as Partial<PushPayload> | null;
    if (data?.title) return data as PushPayload;
  } catch {
    // Carga ilegible: se muestra un aviso genérico igualmente.
  }
  return { title: "Flux", body: "Tienes algo pendiente.", tag: "flux", url: "/" };
}

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  notification.close();

  const data = (notification.data ?? {}) as {
    url?: string;
    habitId?: string;
    taskId?: string;
    payload?: PushPayload;
  };

  // Las acciones escriben en el servidor: la app puede estar cerrada y luego
  // lo recibe todo por sync (D-044).
  if (event.action) {
    event.waitUntil(runAction(event.action, data));
    return;
  }

  event.waitUntil(openApp(data.url ?? "/"));
});

async function runAction(
  action: string,
  data: { habitId?: string; taskId?: string; payload?: PushPayload; url?: string },
): Promise<void> {
  try {
    await fetch("/api/notifications/action", {
      method: "POST",
      headers: { "content-type": "application/json", "x-flux": "1" },
      credentials: "same-origin",
      body: JSON.stringify({
        action,
        habitId: data.habitId,
        taskId: data.taskId,
        payload: data.payload,
      }),
    });
  } catch {
    // Sin red el toque se pierde; la app sigue mostrando el pendiente.
  }

  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: "FLUX_SYNC" });
}

/** Reutiliza una ventana abierta antes de abrir otra. */
async function openApp(url: string): Promise<void> {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) {
    if ("focus" in client) {
      await client.focus();
      if ("navigate" in client) await client.navigate(url).catch(() => null);
      return;
    }
  }
  await self.clients.openWindow(url);
}

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Flux</title>
<style>
  body { margin:0; min-height:100dvh; display:grid; place-items:center; background:#070707;
         color:#f2f2f2; font-family: ui-monospace, monospace; text-align:center; padding:24px; }
  p { color:#8a8a8a; font-size:13px; line-height:1.6; }
</style></head>
<body><main>
  <h1 style="font-size:28px;letter-spacing:.04em">flux</h1>
  <p>No se pudo cargar la app en este momento.<br>Vuelve a abrirla en un momento.</p>
</main></body></html>`;
