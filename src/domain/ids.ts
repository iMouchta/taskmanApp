/**
 * Identificadores — ARCHITECTURE §4.1.
 *
 * UUIDv7: 48 bits de timestamp + versión + aleatorio. Ordenables por tiempo, lo
 * que mantiene el orden natural de las listas y ayuda a los índices.
 *
 * El dominio no lee el reloj: el instante entra como parámetro.
 */

const HEX = "0123456789abcdef";

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += HEX[byte >> 4] + HEX[byte & 0x0f];
  }
  return out;
}

/**
 * Genera un UUIDv7 a partir del instante dado.
 *
 * @param now epoch ms
 * @param random fuente de bytes aleatorios (inyectable en tests)
 */
export function uuidv7(now: number, random: (length: number) => Uint8Array = randomBytes): string {
  if (!Number.isFinite(now) || now < 0) {
    throw new Error(`Instante inválido para uuidv7: ${now}`);
  }
  const timestamp = Math.floor(now);
  const bytes = new Uint8Array(16);

  // 48 bits de milisegundos, big-endian.
  bytes[0] = Math.floor(timestamp / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(timestamp / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(timestamp / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(timestamp / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(timestamp / 2 ** 8) & 0xff;
  bytes[5] = timestamp & 0xff;

  const rand = random(10);
  bytes.set(rand, 6);

  bytes[6] = (bytes[6]! & 0x0f) | 0x70; // versión 7
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // variante RFC 4122

  const hex = toHex(bytes);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Milisegundos codificados en un UUIDv7 (para ordenar o depurar). */
export function uuidv7Timestamp(id: string): number {
  if (!isUuid(id)) throw new Error(`UUID inválido: ${id}`);
  return Number.parseInt(id.slice(0, 8) + id.slice(9, 13), 16);
}

/**
 * Id determinista del grant semanal de una recompensa (SPEC §6.2): permite que
 * cliente y servidor cierren la misma semana sin duplicar la entrada.
 */
export function grantId(rewardId: string, weekId: string): string {
  return `grant:${rewardId}:${weekId}`;
}

export function isGrantId(id: string): boolean {
  return id.startsWith("grant:");
}

/** Clave de idempotencia de una notificación (SPEC §9.3). */
export function notificationKey(parts: {
  kind: string;
  entityId?: string | null;
  date: string;
  time?: string | null;
}): string {
  return [parts.kind, parts.entityId ?? "-", parts.date, parts.time ?? "-"].join(":");
}
