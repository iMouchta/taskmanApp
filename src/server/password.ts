/**
 * Contraseña única con scrypt de `node:crypto` (ARCHITECTURE §6.4).
 * Formato: `scrypt$N$r$p$saltBase64$hashBase64`.
 */
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

const N = 16_384;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, rawN, rawR, rawP, saltB64, hashB64] = parts;
  const parameters = {
    N: Number(rawN),
    r: Number(rawR),
    p: Number(rawP),
  };
  if (!Number.isInteger(parameters.N) || !Number.isInteger(parameters.r)) return false;

  const expected = Buffer.from(hashB64!, "base64");
  const key = await scrypt(password, Buffer.from(saltB64!, "base64"), expected.length, parameters);
  return key.length === expected.length && timingSafeEqual(key, expected);
}
