import { describe, expect, it } from "vitest";

import { grantId, isGrantId, isUuid, notificationKey, uuidv7, uuidv7Timestamp } from "../ids";
import { logicalDateSchema, settingsSchema, tableSchemas, transactionSchema } from "../schemas";
import { defaultSettings } from "../schemas";
import { T0, TZ, transaction } from "./fixtures";

describe("uuidv7", () => {
  it("tiene forma de UUID versión 7", () => {
    const id = uuidv7(T0);
    expect(isUuid(id)).toBe(true);
    expect(id[14]).toBe("7");
    expect(["8", "9", "a", "b"]).toContain(id[19]);
  });

  it("codifica el instante y se ordena por tiempo", () => {
    const first = uuidv7(T0);
    const second = uuidv7(T0 + 1000);
    expect(uuidv7Timestamp(first)).toBe(T0);
    expect(first < second).toBe(true);
  });

  it("dos ids del mismo milisegundo son distintos", () => {
    const ids = new Set(Array.from({ length: 50 }, () => uuidv7(T0)));
    expect(ids.size).toBe(50);
  });

  it("acepta una fuente de aleatoriedad inyectada", () => {
    const fixed = () => new Uint8Array(10).fill(0xaa);
    expect(uuidv7(T0, fixed)).toBe(uuidv7(T0, fixed));
  });

  it("rechaza instantes inválidos", () => {
    expect(() => uuidv7(-1)).toThrow();
    expect(() => uuidv7(Number.NaN)).toThrow();
    expect(() => uuidv7Timestamp("no-es-uuid")).toThrow();
  });
});

describe("ids deterministas", () => {
  it("grantId depende de recompensa y semana", () => {
    expect(grantId("r-cig", "2026-W49")).toBe("grant:r-cig:2026-W49");
    expect(isGrantId(grantId("r-cig", "2026-W49"))).toBe(true);
    expect(isGrantId(uuidv7(T0))).toBe(false);
  });

  it("notificationKey compone tipo, entidad, fecha y hora", () => {
    expect(
      notificationKey({ kind: "habit", entityId: "h-gym", date: "2026-12-02", time: "18:00" }),
    ).toBe("habit:h-gym:2026-12-02:18:00");
    expect(notificationKey({ kind: "daily", date: "2026-12-02" })).toBe("daily:-:2026-12-02:-");
  });
});

describe("esquemas", () => {
  it("valida fechas lógicas", () => {
    expect(logicalDateSchema.safeParse("2026-12-05").success).toBe(true);
    expect(logicalDateSchema.safeParse("2026-13-05").success).toBe(false);
    expect(logicalDateSchema.safeParse(20261205).success).toBe(false);
  });

  it("los settings por defecto son válidos", () => {
    const parsed = settingsSchema.safeParse(defaultSettings(T0, TZ));
    expect(parsed.success).toBe(true);
    expect(defaultSettings(T0, TZ).dayStartHour).toBe(4);
    expect(defaultSettings(T0, TZ).restDaysPerMonth).toBe(4);
    expect(defaultSettings(T0, TZ).globalStreakThreshold).toBe(70);
  });

  it("rechaza una hora de corte fuera de 0–6", () => {
    const bad = { ...defaultSettings(T0, TZ), dayStartHour: 9 };
    expect(settingsSchema.safeParse(bad).success).toBe(false);
  });

  it("una transferencia necesita cuenta de destino y no lleva categoría", () => {
    const ok = transaction({
      accountId: "a1",
      toAccountId: "a2",
      amount: 100,
      date: "2026-12-02",
      type: "transfer",
    });
    expect(transactionSchema.safeParse(ok).success).toBe(true);

    const sinDestino = { ...ok, toAccountId: null };
    expect(transactionSchema.safeParse(sinDestino).success).toBe(false);

    const conCategoria = { ...ok, categoryId: "comida" };
    expect(transactionSchema.safeParse(conCategoria).success).toBe(false);

    const mismaCuenta = { ...ok, toAccountId: "a1" };
    expect(transactionSchema.safeParse(mismaCuenta).success).toBe(false);
  });

  it("un egreso no lleva cuenta de destino", () => {
    const egreso = transaction({ accountId: "a1", amount: 100, date: "2026-12-02" });
    expect(transactionSchema.safeParse(egreso).success).toBe(true);
    expect(transactionSchema.safeParse({ ...egreso, toAccountId: "a2" }).success).toBe(false);
  });

  it("hay un esquema por cada tabla sincronizable", () => {
    expect(Object.keys(tableSchemas)).toEqual([
      "settings",
      "categories",
      "routines",
      "habits",
      "habit_logs",
      "rest_days",
      "rewards",
      "reward_ledger",
      "tasks",
      "accounts",
      "finance_categories",
      "transactions",
    ]);
  });
});
