/**
 * Reporte de errores del cliente (ARCHITECTURE §6.7).
 *
 * Consola siempre, cola en IndexedDB cuando no hay red y envío a
 * `/api/client-errors` cuando la hay. Deduplica por hash de `message + stack` y
 * no pasa de 20 por hora, para que un bucle de errores no inunde el servidor.
 */
import { db } from "@/data/db";
import { getMeta, META_KEYS, setMeta } from "@/data/meta";

export type ErrorContext = Record<string, unknown>;

export type QueuedError = {
  message: string;
  stack: string | null;
  context: ErrorContext;
  at: number;
  hash: string;
};

const MAX_PER_HOUR = 20;
const MAX_QUEUE = 50;
const ENDPOINT = "/api/client-errors";

function hashOf(message: string, stack: string | null): string {
  let hash = 0;
  const source = `${message}\n${stack ?? ""}`;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
}

export function reportError(error: unknown, context: ErrorContext = {}): void {
  if (typeof window === "undefined") return;

  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? (error.stack ?? null) : null;
  const payload: ErrorContext = { route: window.location.pathname, ...context };

  console.error("[flux] error", error, payload);

  void enqueueAndFlush({
    message,
    stack,
    context: payload,
    at: Date.now(),
    hash: hashOf(message, stack),
  }).catch(() => {
    // Reportar un error nunca puede provocar otro.
  });
}

async function enqueueAndFlush(entry: QueuedError): Promise<void> {
  const database = db();
  const queue = await getMeta<QueuedError[]>(database, META_KEYS.errorQueue, []);

  const hourAgo = entry.at - 3_600_000;
  const recent = queue.filter((item) => item.at > hourAgo);
  if (recent.length >= MAX_PER_HOUR) return;
  if (recent.some((item) => item.hash === entry.hash)) return;

  const next = [...recent, entry].slice(-MAX_QUEUE);
  await setMeta(database, META_KEYS.errorQueue, next);
  await flushErrorQueue();
}

/** Envía lo acumulado; lo que no entra se queda para el próximo intento. */
export async function flushErrorQueue(fetcher: typeof fetch = fetch): Promise<number> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return 0;

  const database = db();
  const queue = await getMeta<QueuedError[]>(database, META_KEYS.errorQueue, []);
  if (queue.length === 0) return 0;

  try {
    const response = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-flux": "1" },
      body: JSON.stringify({
        errors: queue.map((item) => ({
          message: item.message,
          stack: item.stack,
          context: item.context,
        })),
      }),
    });
    if (!response.ok) return 0;
    await setMeta(database, META_KEYS.errorQueue, []);
    return queue.length;
  } catch {
    return 0;
  }
}
