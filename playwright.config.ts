import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke en viewport móvil (PLAN fase 11).
 *
 * Levanta el servidor propio ya compilado sobre una base temporal: el flujo que
 * se prueba es el real, incluido `/api/*`. Sin VAPID y sin scheduler: el smoke
 * no debe depender de la red ni del reloj.
 */
const PORT = 3190;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Pixel 7"],
    // El smoke corre en Chromium headless: el canal de Chrome no está instalado.
    channel: undefined,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/serve.mjs",
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      FLUX_DATA_DIR: ".playwright-data",
      FLUX_SCHEDULER: "0",
      NODE_ENV: "production",
      // Contraseña solo para el smoke; el hash no protege nada real.
      FLUX_PASSWORD_HASH:
        "scrypt$16384$8$1$L64OU80edVg+5jJJj6Wntg==$Wz9bDR/CMFMPsvYA7TUbD91c/TOUFyg0MZ44P5iXA7M=",
    },
  },
});
