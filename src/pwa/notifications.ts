/**
 * Notificaciones en el cliente (SPEC §9.3): el permiso se pide **desde un
 * botón**, nunca al abrir la app. La suscripción se guarda en el servidor
 * propio; sin claves VAPID no se intenta nada.
 */
import { serviceWorkerEnabled } from "./register";

export type NotificationStatus =
  | "unsupported" /* el navegador no tiene Push */
  | "unconfigured" /* el servidor no tiene claves VAPID */
  | "denied"
  | "default"
  | "subscribed";

export function notificationsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "PushManager" in window &&
    serviceWorkerEnabled()
  );
}

export function permission(): NotificationPermission | null {
  if (typeof window === "undefined" || !("Notification" in window)) return null;
  return Notification.permission;
}

async function publicKey(): Promise<string | null> {
  const response = await fetch("/api/push/key", { credentials: "same-origin" });
  if (!response.ok) return null;
  const body = (await response.json()) as { publicKey: string | null };
  return body.publicKey;
}

export async function currentStatus(): Promise<NotificationStatus> {
  if (!notificationsSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";

  const key = await publicKey().catch(() => null);
  if (!key) return "unconfigured";

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) return "subscribed";
  return Notification.permission === "granted" ? "default" : "default";
}

/** Pide permiso y suscribe. Solo desde un gesto de la persona. */
export async function enableNotifications(): Promise<
  { ok: true } | { ok: false; status: NotificationStatus }
> {
  if (!notificationsSupported()) return { ok: false, status: "unsupported" };

  const key = await publicKey().catch(() => null);
  if (!key) return { ok: false, status: "unconfigured" };

  const granted = await Notification.requestPermission();
  if (granted !== "granted") return { ok: false, status: "denied" };

  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    }));

  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-flux": "1" },
    credentials: "same-origin",
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) return { ok: false, status: "unconfigured" };

  return { ok: true };
}

export async function disableNotifications(): Promise<void> {
  if (!notificationsSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  await fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-flux": "1" },
    credentials: "same-origin",
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => null);

  await subscription.unsubscribe();
}

export async function sendTestNotification(): Promise<boolean> {
  const response = await fetch("/api/push/test", {
    method: "POST",
    headers: { "x-flux": "1" },
    credentials: "same-origin",
  }).catch(() => null);
  if (!response?.ok) return false;
  const body = (await response.json()) as { ok: boolean };
  return body.ok;
}

/** La clave VAPID viaja en base64url y `subscribe` la quiere en bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/gu, "+").replace(/_/gu, "/");
  const raw = atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
