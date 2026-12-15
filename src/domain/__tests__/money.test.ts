import { describe, expect, it } from "vitest";

import {
  accountBalance,
  expensesByCategory,
  formatAmount,
  formatAmountPlain,
  groupByDay,
  monthTotals,
  parseAmount,
  rangeTotals,
  sumAmounts,
  totalBalance,
} from "../money";
import { account, d, transaction } from "./fixtures";

describe("parseAmount (SPEC §10 y §13.13)", () => {
  it("coma como separador decimal", () => {
    expect(parseAmount("12,50")).toBe(1250);
    expect(parseAmount("0,1")).toBe(10);
    expect(parseAmount("0,2")).toBe(20);
    expect(parseAmount("0,05")).toBe(5);
  });

  it("punto como separador decimal", () => {
    expect(parseAmount("12.50")).toBe(1250);
    expect(parseAmount("0.1")).toBe(10);
  });

  it("SPEC §13.13 — 0,1 + 0,2 se guardan como 10 + 20 = 30 exactos", () => {
    const a = parseAmount("0,1")!;
    const b = parseAmount("0,2")!;
    expect(a + b).toBe(30);
    expect(Number.isInteger(a + b)).toBe(true);
  });

  it("separadores de miles", () => {
    expect(parseAmount("1.234,56")).toBe(123456);
    expect(parseAmount("1,234.56")).toBe(123456);
    expect(parseAmount("1.234.567,89")).toBe(123456789);
    expect(parseAmount("12.345")).toBe(1234500); // 12 345, no 12,345
  });

  it("enteros sin decimales", () => {
    expect(parseAmount("12")).toBe(1200);
    expect(parseAmount("0")).toBe(0);
    expect(parseAmount("1000")).toBe(100000);
  });

  it("limpia símbolos y espacios", () => {
    expect(parseAmount("Bs 12,50")).toBe(1250);
    expect(parseAmount("  12,50 € ")).toBe(1250);
    expect(parseAmount("$1.234,56")).toBe(123456);
  });

  it("negativos", () => {
    expect(parseAmount("-3,20")).toBe(-320);
  });

  it("devuelve null si no hay número", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount(",")).toBeNull();
    expect(parseAmount("-")).toBeNull();
  });

  it("recorta a dos decimales", () => {
    expect(parseAmount("12,5")).toBe(1250);
    expect(parseAmount("12,567")).toBe(1256700); // tres dígitos ⇒ miles, no decimales
  });
});

describe("formateo", () => {
  it("formatAmountPlain", () => {
    expect(formatAmountPlain(1250)).toBe("12,50");
    expect(formatAmountPlain(5)).toBe("0,05");
    expect(formatAmountPlain(0)).toBe("0,00");
    expect(formatAmountPlain(-320)).toBe("−3,20");
  });

  it("formatAmount usa la moneda de Ajustes", () => {
    expect(formatAmount(1250, "EUR")).toContain("12,50");
    expect(formatAmount(1250, null)).toBe("12,50");
  });

  it("sumAmounts mantiene enteros", () => {
    expect(sumAmounts([10, 20, 5])).toBe(35);
    expect(sumAmounts([])).toBe(0);
  });
});

describe("saldos (SPEC §10)", () => {
  const efectivo = account({ id: "a-efectivo", name: "Efectivo", initialBalance: 10000 });
  const banco = account({ id: "a-banco", name: "Banco", kind: "bank", initialBalance: 50000 });

  it("inicial + ingresos − egresos", () => {
    const txs = [
      transaction({ accountId: "a-efectivo", amount: 2500, date: "2026-12-01", type: "expense" }),
      transaction({ accountId: "a-efectivo", amount: 1000, date: "2026-12-02", type: "income" }),
    ];
    expect(accountBalance(efectivo, txs)).toBe(10000 - 2500 + 1000);
  });

  it("las transferencias mueven dinero entre cuentas sin cambiar el total", () => {
    const txs = [
      transaction({
        accountId: "a-banco",
        toAccountId: "a-efectivo",
        amount: 20000,
        date: "2026-12-01",
        type: "transfer",
      }),
    ];
    expect(accountBalance(banco, txs)).toBe(30000);
    expect(accountBalance(efectivo, txs)).toBe(30000);
    expect(totalBalance([efectivo, banco], txs)).toBe(60000);
    expect(totalBalance([efectivo, banco], [])).toBe(60000);
  });

  it("los movimientos borrados no cuentan", () => {
    const txs = [
      {
        ...transaction({ accountId: "a-efectivo", amount: 2500, date: "2026-12-01" }),
        deletedAt: 1,
      },
    ];
    expect(accountBalance(efectivo, txs)).toBe(10000);
  });

  it("las cuentas borradas no entran en el total", () => {
    const borrada = account({ id: "a-x", name: "Vieja", initialBalance: 999, deletedAt: 1 });
    expect(totalBalance([efectivo, borrada], [])).toBe(10000);
  });
});

describe("totales y agrupaciones", () => {
  const txs = [
    transaction({
      accountId: "a1",
      amount: 3000,
      date: "2026-12-01",
      type: "expense",
      categoryId: "comida",
    }),
    transaction({
      accountId: "a1",
      amount: 1500,
      date: "2026-12-01",
      type: "expense",
      categoryId: "transporte",
    }),
    transaction({
      accountId: "a1",
      amount: 90000,
      date: "2026-12-02",
      type: "income",
      categoryId: "sueldo",
    }),
    transaction({
      accountId: "a1",
      amount: 2000,
      date: "2026-12-15",
      type: "expense",
      categoryId: "comida",
    }),
    transaction({
      accountId: "a1",
      amount: 500,
      date: "2027-01-02",
      type: "expense",
      categoryId: "comida",
    }),
    transaction({
      accountId: "a1",
      toAccountId: "a2",
      amount: 10000,
      date: "2026-12-03",
      type: "transfer",
    }),
  ];

  it("monthTotals ignora transferencias y otros meses", () => {
    expect(monthTotals(txs, "2026-12")).toEqual({
      income: 90000,
      expense: 6500,
      net: 83500,
    });
  });

  it("rangeTotals respeta los límites", () => {
    expect(rangeTotals(txs, d("2026-12-01"), d("2026-12-01"))).toEqual({
      income: 0,
      expense: 4500,
      net: -4500,
    });
  });

  it("expensesByCategory ordena de mayor a menor con su porcentaje", () => {
    const result = expensesByCategory(txs, d("2026-12-01"), d("2026-12-31"));
    expect(result[0]).toMatchObject({ categoryId: "comida", amount: 5000 });
    expect(result[1]).toMatchObject({ categoryId: "transporte", amount: 1500 });
    expect(result[0]!.share).toBeCloseTo((5000 / 6500) * 100, 5);
  });

  it("groupByDay devuelve los días del más reciente al más antiguo", () => {
    const grouped = groupByDay(txs, d("2026-12-01"), d("2026-12-31"));
    expect(grouped.map((group) => group.date)).toEqual([
      "2026-12-15",
      "2026-12-03",
      "2026-12-02",
      "2026-12-01",
    ]);
    expect(grouped[3]!.net).toBe(-4500);
    expect(grouped[1]!.net).toBe(0); // la transferencia no suma ni resta
  });
});
