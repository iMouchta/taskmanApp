import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FluxServerDb } from "../db";
import { listSubscriptions, removeSubscription, resetPush, saveSubscription, sendPush } from "../push";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

let database: FluxServerDb;

const SUBSCRIPTION = {
  endpoint: "https://push.test/abc",
  keys: { p256dh: "clave-publica", auth: "secreto" },
};

beforeEach(() => {
  testEnv();
  resetPush();
  database = freshServerDatabase();
});

afterEach(() => {
  closeServerDatabase(database);
});

describe("suscripciones push", () => {
  it("guarda una suscripción y actualiza sus claves sin duplicarla", () => {
    saveSubscription(database, SUBSCRIPTION, 1000);
    saveSubscription(
      database,
      { endpoint: SUBSCRIPTION.endpoint, keys: { p256dh: "nueva", auth: "otra" } },
      2000,
    );

    const rows = listSubscriptions(database);
    expect(rows).toHaveLength(1);
    expect(rows[0].p256dh).toBe("nueva");
  });

  it("la borra al darse de baja", () => {
    saveSubscription(database, SUBSCRIPTION, 1000);
    removeSubscription(database, SUBSCRIPTION.endpoint);
    expect(listSubscriptions(database)).toEqual([]);
  });
});

describe("envío", () => {
  const payload = { title: "Flux", body: "Hola", tag: "t", url: "/" };

  it("envía a cada suscripción y anota el último acierto", async () => {
    saveSubscription(database, SUBSCRIPTION, 1000);
    saveSubscription(
      database,
      { endpoint: "https://push.test/2", keys: { p256dh: "a", auth: "b" } },
      1000,
    );

    const sender = vi.fn().mockResolvedValue({ statusCode: 201 });
    const result = await sendPush(database, payload, { sender, now: 5000 });

    expect(result).toEqual({ sent: 2, removed: 0 });
    expect(sender).toHaveBeenCalledTimes(2);
    expect(listSubscriptions(database).every((row) => row.lastSuccessAt === 5000)).toBe(true);
  });

  it("borra la suscripción que el navegador ya no reconoce (410)", async () => {
    saveSubscription(database, SUBSCRIPTION, 1000);

    const sender = vi.fn().mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    const result = await sendPush(database, payload, { sender, now: 5000 });

    expect(result).toEqual({ sent: 0, removed: 1 });
    expect(listSubscriptions(database)).toEqual([]);
  });

  it("un fallo pasajero no borra nada ni lanza", async () => {
    saveSubscription(database, SUBSCRIPTION, 1000);

    const sender = vi.fn().mockRejectedValue(Object.assign(new Error("boom"), { statusCode: 500 }));
    const result = await sendPush(database, payload, { sender, now: 5000 });

    expect(result).toEqual({ sent: 0, removed: 0 });
    expect(listSubscriptions(database)).toHaveLength(1);
  });

  it("sin claves VAPID no intenta salir a la red", async () => {
    saveSubscription(database, SUBSCRIPTION, 1000);
    const result = await sendPush(database, payload, { now: 5000 });
    expect(result).toEqual({ sent: 0, removed: 0 });
  });
});
