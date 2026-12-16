/**
 * Variables de entorno del servidor (ARCHITECTURE §6.2).
 *
 * Se validan una sola vez y con zod: si falta algo imprescindible en
 * producción, el servidor no arranca.
 */
import { z } from "zod";

const envSchema = z.object({
  FLUX_DATA_DIR: z.string().min(1).default("./data"),
  FLUX_PASSWORD_HASH: z.string().default(""),
  FLUX_SESSION_DAYS: z.coerce.number().int().positive().max(365).default(90),
  FLUX_VAPID_PUBLIC: z.string().default(""),
  FLUX_VAPID_PRIVATE: z.string().default(""),
  FLUX_VAPID_SUBJECT: z.string().default(""),
  FLUX_PUBLIC_ORIGIN: z.string().default(""),
  PORT: z.coerce.number().int().positive().max(65_535).default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

export type FluxEnv = z.infer<typeof envSchema> & {
  isProduction: boolean;
  /** Hay contraseña configurada; si no, en desarrollo se acepta "dev". */
  hasPassword: boolean;
  /** Push configurado (clave pública y privada). */
  hasPush: boolean;
};

let cached: FluxEnv | null = null;

export function env(source: NodeJS.ProcessEnv = process.env): FluxEnv {
  if (cached) return cached;

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Variables de entorno inválidas — ${detail}`);
  }

  const value = parsed.data;
  const isProduction = value.NODE_ENV === "production";
  const hasPassword = value.FLUX_PASSWORD_HASH.trim() !== "";

  if (isProduction && !hasPassword) {
    throw new Error(
      "FLUX_PASSWORD_HASH es obligatorio en producción. Genera uno con `pnpm flux:hash-password`.",
    );
  }

  cached = {
    ...value,
    isProduction,
    hasPassword,
    hasPush:
      value.FLUX_VAPID_PUBLIC.trim() !== "" && value.FLUX_VAPID_PRIVATE.trim() !== "",
  };
  return cached;
}

/** Solo para los tests: olvida la lectura anterior. */
export function resetEnv(): void {
  cached = null;
}
