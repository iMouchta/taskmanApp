/**
 * Criterio de aceptación de la Fase 10: las transferencias no alteran el total
 * y los saldos que muestra la pantalla son los que calcula `money.ts`.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { accountBalance, monthTotals, parseAmount, totalBalance } from "@/domain/money";
import type { Account, Transaction } from "@/domain/schemas";
import { asLogicalDate, monthId as monthIdOf } from "@/domain/time";

import type { FluxDatabase } from "../db";
import { useAccountBalances, useMonthFinance, useTotalBalance } from "../hooks";
import { financeRepo } from "../repos";
import { seedIfEmpty } from "../seed";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const TODAY = asLogicalDate("2026-12-02");
const MONTH = monthIdOf(TODAY);

let database: FluxDatabase;
let ctx: ReturnType<typeof context>;
let cash: Account;
let bank: Account;

async function readTransactions(): Promise<Transaction[]> {
  const rows = await database.transactions.toArray();
  return rows.filter((row) => row.deletedAt === null);
}

async function readAccounts(): Promise<Account[]> {
  const rows = await database.accounts.toArray();
  return rows.filter((row) => row.deletedAt === null);
}

beforeEach(async () => {
  database = freshDatabase();
  ctx = context(database, T0);
  await seedIfEmpty({ timezone: TZ, startDate: TODAY }, ctx);

  // La semilla puede traer cuentas; estas son las del test.
  cash = await financeRepo.addAccount(
    { name: "Efectivo test", emoji: "▣", kind: "cash", initialBalance: 50_000 },
    ctx,
  );
  bank = await financeRepo.addAccount(
    { name: "Banco test", emoji: "▤", kind: "bank", initialBalance: 120_000 },
    ctx,
  );
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("saldos", () => {
  it("una transferencia mueve dinero sin cambiar el total", async () => {
    const before = totalBalance(await readAccounts(), await readTransactions());

    await financeRepo.addTransaction(
      { type: "transfer", accountId: cash.id, toAccountId: bank.id, amount: 20_000, date: TODAY },
      ctx,
    );

    const accounts = await readAccounts();
    const transactions = await readTransactions();
    expect(totalBalance(accounts, transactions)).toBe(before);
    expect(accountBalance(cash, transactions)).toBe(30_000);
    expect(accountBalance(bank, transactions)).toBe(140_000);
  });

  it("los saldos de la pantalla son los de money.ts", async () => {
    await financeRepo.addTransaction(
      { type: "expense", accountId: cash.id, amount: 7_550, date: TODAY },
      ctx,
    );
    await financeRepo.addTransaction(
      { type: "income", accountId: bank.id, amount: 300_000, date: TODAY },
      ctx,
    );
    await financeRepo.addTransaction(
      { type: "transfer", accountId: bank.id, toAccountId: cash.id, amount: 45_000, date: TODAY },
      ctx,
    );

    const accounts = await readAccounts();
    const transactions = await readTransactions();

    const { result } = renderHook(() => useAccountBalances());
    await waitFor(() => expect(result.current).toBeDefined());

    for (const entry of result.current!) {
      const expected = accountBalance(entry.account, transactions);
      expect(entry.balance).toBe(expected);
    }

    const totals = renderHook(() => useTotalBalance());
    await waitFor(() => expect(totals.result.current).toBeDefined());
    expect(totals.result.current).toBe(totalBalance(accounts, transactions));
  });

  it("borrar un movimiento devuelve el saldo y deshacer lo repone", async () => {
    const before = totalBalance(await readAccounts(), await readTransactions());

    const expense = await financeRepo.addTransaction(
      { type: "expense", accountId: cash.id, amount: 12_345, date: TODAY },
      ctx,
    );
    expect(totalBalance(await readAccounts(), await readTransactions())).toBe(before - 12_345);

    await financeRepo.removeTransaction(expense.id, ctx);
    expect(totalBalance(await readAccounts(), await readTransactions())).toBe(before);

    await financeRepo.undoRemoveTransaction(expense.id, ctx);
    expect(totalBalance(await readAccounts(), await readTransactions())).toBe(before - 12_345);
  });
});

describe("resumen del mes", () => {
  it("coincide con monthTotals e ignora las transferencias", async () => {
    await financeRepo.addTransaction(
      { type: "income", accountId: bank.id, amount: 500_000, date: TODAY },
      ctx,
    );
    await financeRepo.addTransaction(
      { type: "expense", accountId: cash.id, amount: 23_400, date: TODAY },
      ctx,
    );
    await financeRepo.addTransaction(
      { type: "transfer", accountId: bank.id, toAccountId: cash.id, amount: 99_900, date: TODAY },
      ctx,
    );

    const expected = monthTotals(await readTransactions(), MONTH);
    const { result } = renderHook(() => useMonthFinance(MONTH));
    await waitFor(() => expect(result.current).toBeDefined());

    expect(result.current!.totals).toEqual(expected);
    // La transferencia no entra ni como ingreso ni como egreso.
    expect(expected.income).toBe(500_000);
    expect(expected.expense).toBe(23_400);
    expect(expected.net).toBe(476_600);
  });

  it("los egresos por categoría suman el total de egresos del mes", async () => {
    const expenses = await financeRepo.categories("expense", ctx);
    expect(expenses.length).toBeGreaterThan(1);

    await financeRepo.addTransaction(
      {
        type: "expense",
        accountId: cash.id,
        amount: 10_000,
        date: TODAY,
        categoryId: expenses[0]!.id,
      },
      ctx,
    );
    await financeRepo.addTransaction(
      {
        type: "expense",
        accountId: cash.id,
        amount: 30_000,
        date: TODAY,
        categoryId: expenses[1]!.id,
      },
      ctx,
    );
    await financeRepo.addTransaction(
      { type: "expense", accountId: cash.id, amount: 5_000, date: TODAY },
      ctx,
    );

    const { result } = renderHook(() => useMonthFinance(MONTH));
    await waitFor(() => expect(result.current).toBeDefined());

    const byCategory = result.current!.byCategory;
    const sum = byCategory.reduce((total, entry) => total + entry.amount, 0);
    expect(sum).toBe(result.current!.totals.expense);
    // De mayor a menor, y el sin categoría también cuenta.
    expect(byCategory[0]!.amount).toBe(30_000);
    expect(byCategory.some((entry) => entry.categoryId === null)).toBe(true);
    expect(Math.round(byCategory[0]!.share)).toBe(67);
  });
});

describe("la hoja de alta rápida", () => {
  it("lo tecleado llega a la base en centavos enteros", async () => {
    // El teclado compone centavos: 1,2,5,0 → 1250.
    const typed = [1, 2, 5, 0].reduce((value, digit) => value * 10 + digit, 0);
    expect(typed).toBe(parseAmount("12,50"));

    const created = await financeRepo.addTransaction(
      { type: "expense", accountId: cash.id, amount: typed, date: TODAY },
      ctx,
    );

    expect(Number.isInteger(created.amount)).toBe(true);
    expect(created.amount).toBe(1250);
    expect(created.categoryId).toBeNull();
  });

  it("una transferencia nunca guarda categoría", async () => {
    const categories = await financeRepo.categories("expense", ctx);
    const created = await financeRepo.addTransaction(
      {
        type: "transfer",
        accountId: cash.id,
        toAccountId: bank.id,
        amount: 1_000,
        date: TODAY,
        categoryId: categories[0]!.id,
      },
      ctx,
    );

    expect(created.categoryId).toBeNull();
    expect(created.toAccountId).toBe(bank.id);
  });
});
