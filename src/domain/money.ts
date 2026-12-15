/**
 * Dinero — SPEC §10.
 *
 * Todos los montos son **enteros en unidades menores** (centavos). Nunca float:
 * 0,1 + 0,2 se guarda como 10 + 20 = 30 (SPEC §13.13).
 */
import type { Account, Transaction } from "./schemas";
import { monthRange, type LogicalDate } from "./time";

/** Decimales de la moneda. Se asumen 2 (ver DECISIONS). */
export const MINOR_UNITS = 100;

/**
 * Interpreta lo que se escribe en la UI y devuelve centavos enteros.
 *
 * Acepta "12,50", "12.50", "1.234,56", "1,234.56", "12", "Bs 12,50", "-3,20".
 * Devuelve `null` si no hay un número reconocible.
 */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[^\d,.-]/g, "").trim();
  if (cleaned === "" || cleaned === "-" || cleaned === "." || cleaned === ",") return null;

  const negative = cleaned.startsWith("-");
  const digitsOnly = cleaned.replace(/-/g, "");
  if (digitsOnly === "") return null;

  const lastComma = digitsOnly.lastIndexOf(",");
  const lastDot = digitsOnly.lastIndexOf(".");
  const lastSeparator = Math.max(lastComma, lastDot);

  let integerPart = digitsOnly;
  let decimalPart = "";

  if (lastSeparator !== -1) {
    const tail = digitsOnly.slice(lastSeparator + 1);
    const isDecimalSeparator =
      tail.length > 0 && tail.length <= 2 && !tail.includes(",") && !tail.includes(".");
    if (isDecimalSeparator) {
      integerPart = digitsOnly.slice(0, lastSeparator);
      decimalPart = tail;
    }
  }

  const integerDigits = integerPart.replace(/[,.]/g, "");
  const decimalDigits = decimalPart.replace(/[,.]/g, "");
  if (integerDigits === "" && decimalDigits === "") return null;
  if (!/^\d*$/.test(integerDigits) || !/^\d*$/.test(decimalDigits)) return null;

  const units = integerDigits === "" ? 0 : Number(integerDigits);
  const cents = Number((decimalDigits + "00").slice(0, 2));
  const total = units * MINOR_UNITS + cents;
  return negative ? -total : total;
}

/** Centavos → "12,50" (sin símbolo). */
export function formatAmountPlain(cents: number): string {
  const negative = cents < 0;
  const absolute = Math.abs(cents);
  const units = Math.floor(absolute / MINOR_UNITS);
  const rest = absolute % MINOR_UNITS;
  const formatted = `${units.toLocaleString("es-ES")},${String(rest).padStart(2, "0")}`;
  return negative ? `−${formatted}` : formatted;
}

/** Centavos → "12,50 Bs" según la moneda de Ajustes. */
export function formatAmount(cents: number, currency: string | null): string {
  if (!currency) return formatAmountPlain(cents);
  return new Intl.NumberFormat("es", {
    style: "currency",
    currency,
  }).format(cents / MINOR_UNITS);
}

/** Suma de montos en centavos (enteros, sin pérdida de precisión). */
export function sumAmounts(amounts: number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

/* -------------------------------------------------------------------------- */
/* Saldos y totales                                                            */
/* -------------------------------------------------------------------------- */

function liveTransactions(transactions: Transaction[]): Transaction[] {
  return transactions.filter((tx) => tx.deletedAt === null);
}

/**
 * Saldo de una cuenta (SPEC §10): inicial + ingresos − egresos
 * − transferencias salientes + transferencias entrantes.
 */
export function accountBalance(account: Account, transactions: Transaction[]): number {
  let balance = account.initialBalance;
  for (const tx of liveTransactions(transactions)) {
    if (tx.type === "income" && tx.accountId === account.id) balance += tx.amount;
    else if (tx.type === "expense" && tx.accountId === account.id) balance -= tx.amount;
    else if (tx.type === "transfer") {
      if (tx.accountId === account.id) balance -= tx.amount;
      if (tx.toAccountId === account.id) balance += tx.amount;
    }
  }
  return balance;
}

/** Saldo total de todas las cuentas (las transferencias no lo alteran). */
export function totalBalance(accounts: Account[], transactions: Transaction[]): number {
  return sumAmounts(
    accounts
      .filter((account) => account.deletedAt === null)
      .map((account) => accountBalance(account, transactions)),
  );
}

export type RangeTotals = {
  income: number;
  expense: number;
  net: number;
};

/** Ingresos, egresos y neto de un rango de fechas lógicas. */
export function rangeTotals(
  transactions: Transaction[],
  from: LogicalDate,
  to: LogicalDate,
): RangeTotals {
  let income = 0;
  let expense = 0;
  for (const tx of liveTransactions(transactions)) {
    if (tx.date < from || tx.date > to) continue;
    if (tx.type === "income") income += tx.amount;
    else if (tx.type === "expense") expense += tx.amount;
  }
  return { income, expense, net: income - expense };
}

/** Totales de un mes `YYYY-MM`. */
export function monthTotals(transactions: Transaction[], id: string): RangeTotals {
  const { start, end } = monthRange(id);
  return rangeTotals(transactions, start, end);
}

export type CategoryTotal = {
  categoryId: string | null;
  amount: number;
  /** Porcentaje sobre el total del rango (0–100). */
  share: number;
};

/** Egresos agrupados por categoría, de mayor a menor. */
export function expensesByCategory(
  transactions: Transaction[],
  from: LogicalDate,
  to: LogicalDate,
): CategoryTotal[] {
  const totals = new Map<string | null, number>();
  let total = 0;
  for (const tx of liveTransactions(transactions)) {
    if (tx.type !== "expense") continue;
    if (tx.date < from || tx.date > to) continue;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
    total += tx.amount;
  }
  return [...totals.entries()]
    .map(([categoryId, amount]) => ({
      categoryId,
      amount,
      share: total > 0 ? (amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

/** Movimientos agrupados por día, del más reciente al más antiguo. */
export function groupByDay(
  transactions: Transaction[],
  from: LogicalDate,
  to: LogicalDate,
): Array<{ date: LogicalDate; transactions: Transaction[]; net: number }> {
  const byDate = new Map<LogicalDate, Transaction[]>();
  for (const tx of liveTransactions(transactions)) {
    if (tx.date < from || tx.date > to) continue;
    const existing = byDate.get(tx.date);
    if (existing) existing.push(tx);
    else byDate.set(tx.date, [tx]);
  }
  return [...byDate.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, txs]) => ({
      date,
      transactions: txs,
      net: sumAmounts(
        txs.map((tx) =>
          tx.type === "income" ? tx.amount : tx.type === "expense" ? -tx.amount : 0,
        ),
      ),
    }));
}
