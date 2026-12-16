/**
 * Web Push (ARCHITECTURE §6.6).
 *
 * Guarda las suscripciones, envía con VAPID y borra las que el navegador ya
 * no reconoce (404/410). El envío nunca lanza: un aviso perdido no puede
 * tumbar el tick del scheduler.
 */
import { sendNotification, setVapidDetails } from "web-push";

import { sql } from "drizzle-orm";

import type { FluxServerDb } from "./db";
import { schema } from "./db";
import { env } from "./env";
import { log } from "./logger";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type PushPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
  actions?: Array<{ action: string; title: string }>;
  data?: Record<string, unknown>;
};

let configured = false;

function configure(): boolean {
  const configuration = env();
  if (!configuration.hasPush) return false;
  if (!configured) {
    setVapidDetails(
      configuration.FLUX_VAPID_SUBJECT || "mailto:flux@localhost",
      configuration.FLUX_VAPID_PUBLIC,
      configuration.FLUX_VAPID_PRIVATE,
    );
    configured = true;
  }
  return true;
}

/** Solo para los tests: olvida la configuración de VAPID. */
export function resetPush(): void {
  configured = false;
}

export function saveSubscription(
  database: FluxServerDb,
  subscription: PushSubscriptionInput,
  now = Date.now(),
): void {
  database
    .insert(schema.pushSubscriptions)
    .values({
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      createdAt: now,
      lastSuccessAt: null,
    })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    })
    .run();
}

export function removeSubscription(database: FluxServerDb, endpoint: string): void {
  database
    .delete(schema.pushSubscriptions)
    .where(sql`${schema.pushSubscriptions.endpoint} = ${endpoint}`)
    .run();
}

export function listSubscriptions(database: FluxServerDb) {
  return database.select().from(schema.pushSubscriptions).all();
}

export type Sender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
) => Promise<{ statusCode: number }>;

const defaultSender: Sender = async (subscription, payload) => {
  const result = await sendNotification(subscription, payload);
  return { statusCode: result.statusCode };
};

/**
 * Envía a todas las suscripciones. Devuelve cuántas lo recibieron.
 * Los tests inyectan `sender` para no salir a la red.
 */
export async function sendPush(
  database: FluxServerDb,
  payload: PushPayload,
  options: { sender?: Sender; now?: number } = {},
): Promise<{ sent: number; removed: number }> {
  const sender = options.sender ?? defaultSender;
  const now = options.now ?? Date.now();

  if (!options.sender && !configure()) {
    log.warn("Push sin configurar: no hay claves VAPID", { tag: payload.tag });
    return { sent: 0, removed: 0 };
  }

  let sent = 0;
  let removed = 0;

  for (const row of listSubscriptions(database)) {
    try {
      await sender(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify(payload),
      );
      sent += 1;
      database
        .update(schema.pushSubscriptions)
        .set({ lastSuccessAt: now })
        .where(sql`${schema.pushSubscriptions.endpoint} = ${row.endpoint}`)
        .run();
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        removeSubscription(database, row.endpoint);
        removed += 1;
        log.info("Suscripción push caducada, eliminada", { status });
      } else {
        log.warn("No se pudo enviar un push", {
          status: status ?? null,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return { sent, removed };
}
