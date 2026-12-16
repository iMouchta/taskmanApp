import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  clearCookie,
  clientIp,
  createSession,
  destroySession,
  hasCsrfHeader,
  login,
  purgeExpired,
  readCookie,
  readSession,
  resetRateLimit,
  sessionCookie,
  SESSION_COOKIE,
} from "../auth";
import type { FluxServerDb } from "../db";
import { hashPassword, verifyPassword } from "../password";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

const T0 = Date.UTC(2026, 11, 2, 15, 0, 0);
const DAY = 86_400_000;

let database: FluxServerDb;

beforeEach(() => {
  testEnv();
  database = freshServerDatabase();
});

afterEach(() => {
  closeServerDatabase(database);
  resetRateLimit();
});

describe("contraseña con scrypt (ARCHITECTURE §6.4)", () => {
  it("verifica la correcta y rechaza la incorrecta", async () => {
    const stored = await hashPassword("una-contraseña-larga");

    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("una-contraseña-larga", stored)).toBe(true);
    expect(await verifyPassword("otra", stored)).toBe(false);
  });

  it("rechaza un hash con formato raro sin explotar", async () => {
    expect(await verifyPassword("x", "no-es-un-hash")).toBe(false);
    expect(await verifyPassword("x", "scrypt$a$b$c$d$e")).toBe(false);
  });
});

describe("inicio de sesión", () => {
  it("en desarrollo sin hash acepta 'dev' y rechaza lo demás", async () => {
    const ok = await login(database, { password: "dev", ip: "1.1.1.1", now: T0 });
    expect(ok.ok).toBe(true);

    const bad = await login(database, { password: "otra", ip: "2.2.2.2", now: T0 });
    expect(bad).toMatchObject({ ok: false, reason: "bad-password" });
  });

  it("con hash configurado solo acepta esa contraseña", async () => {
    testEnv({ FLUX_PASSWORD_HASH: await hashPassword("secreta-de-verdad") });

    expect((await login(database, { password: "dev", ip: "1.1.1.1", now: T0 })).ok).toBe(false);
    expect(
      (await login(database, { password: "secreta-de-verdad", ip: "1.1.1.1", now: T0 })).ok,
    ).toBe(true);
  });

  it("bloquea tras cinco intentos fallidos desde la misma IP", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login(database, { password: "mala", ip: "9.9.9.9", now: T0 });
    }

    const blocked = await login(database, { password: "dev", ip: "9.9.9.9", now: T0 });
    expect(blocked).toMatchObject({ ok: false, reason: "rate-limited" });
    expect(blocked.ok === false && blocked.retryAfterMs).toBeGreaterThan(0);

    // Otra IP no queda afectada.
    expect((await login(database, { password: "dev", ip: "8.8.8.8", now: T0 })).ok).toBe(true);
  });

  it("pasado el bloqueo se puede volver a intentar", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login(database, { password: "mala", ip: "7.7.7.7", now: T0 });
    }
    const later = T0 + 16 * 60_000;
    expect((await login(database, { password: "dev", ip: "7.7.7.7", now: later })).ok).toBe(true);
  });
});

describe("sesiones", () => {
  it("una sesión válida se reconoce y una caducada no", () => {
    const session = createSession(database, { now: T0 });

    expect(readSession(database, session.id, T0 + DAY)).toMatchObject({ valid: true });
    expect(readSession(database, session.id, T0 + 91 * DAY)).toEqual({ valid: false });
    expect(readSession(database, null, T0)).toEqual({ valid: false });
    expect(readSession(database, "inventada", T0)).toEqual({ valid: false });
  });

  it("renueva de forma deslizante cuando quedan menos de 30 días", () => {
    const session = createSession(database, { now: T0 });

    const soon = readSession(database, session.id, T0 + DAY);
    expect(soon).toMatchObject({ valid: true, renewed: false });

    const late = readSession(database, session.id, T0 + 70 * DAY);
    expect(late).toMatchObject({ valid: true, renewed: true });
    if (late.valid) expect(late.expiresAt).toBeGreaterThan(T0 + 90 * DAY);
  });

  it("cerrar sesión la invalida y las caducadas se purgan", () => {
    const session = createSession(database, { now: T0 });
    destroySession(database, session.id);
    expect(readSession(database, session.id, T0)).toEqual({ valid: false });

    const old = createSession(database, { now: T0 - 200 * DAY });
    purgeExpired(database, T0);
    expect(readSession(database, old.id, T0)).toEqual({ valid: false });
  });
});

describe("cookies y CSRF", () => {
  it("lee la cookie de sesión entre otras", () => {
    const header = `otra=1; ${SESSION_COOKIE}=abc%2D123; mas=2`;
    expect(readCookie(header, SESSION_COOKIE)).toBe("abc-123");
    expect(readCookie(null, SESSION_COOKIE)).toBeNull();
    expect(readCookie("sin-nada", SESSION_COOKIE)).toBeNull();
  });

  it("la cookie es HttpOnly, SameSite=Lax y con Max-Age", () => {
    const cookie = sessionCookie("abc", T0 + 90 * DAY, T0);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toMatch(/Max-Age=\d+/u);
    expect(clearCookie()).toContain("Max-Age=0");
  });

  it("exige la cabecera X-Flux en lo que modifica", () => {
    const withHeader = new Request("http://x/api/sync", {
      method: "POST",
      headers: { "x-flux": "1" },
    });
    expect(hasCsrfHeader(withHeader)).toBe(true);
    expect(hasCsrfHeader(new Request("http://x/api/sync", { method: "POST" }))).toBe(false);
  });

  it("saca la IP de las cabeceras del proxy", () => {
    const request = new Request("http://x/api/health", {
      headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
    });
    expect(clientIp(request)).toBe("203.0.113.5");
    expect(clientIp(new Request("http://x/api/health"))).toBe("local");
  });
});
