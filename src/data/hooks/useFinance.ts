import { useLiveQuery } from "dexie-react-hooks";

import {
  accountBalance,
  expensesByCategory,
  groupByDay,
  monthTotals,
  totalBalance,
} from "@/domain/money";
import type { Account, FinanceCategory, Transaction } from "@/domain/schemas";
import { monthRange, type LogicalDate } from "@/domain/time";

import { db } from "../db";

async function liveAccounts(): Promise<Account[]> {
  const accounts = await db().accounts.toArray();
  return accounts
    .filter((account) => account.deletedAt === null)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

async function liveTransactions(): Promise<Transaction[]> {
  const transactions = await db().transactions.toArray();
  return transactions.filter((transaction) => transaction.deletedAt === null);
}

export function useAccounts(): Account[] | undefined {
  return useLiveQuery(liveAccounts, []);
}

export type AccountWithBalance = { account: Account; balance: number };

export function useAccountBalances(): AccountWithBalance[] | undefined {
  return useLiveQuery(async () => {
    const accounts = await liveAccounts();
    const transactions = await liveTransactions();
    return accounts.map((account) => ({
      account,
      balance: accountBalance(account, transactions),
    }));
  }, []);
}

export function useTotalBalance(): number | undefined {
  return useLiveQuery(async () => totalBalance(await liveAccounts(), await liveTransactions()), []);
}

export function useFinanceCategories(): FinanceCategory[] | undefined {
  return useLiveQuery(async () => {
    const categories = await db().finance_categories.toArray();
    return categories.filter((category) => category.deletedAt === null);
  }, []);
}

export function useTransactions(from: LogicalDate | null, to: LogicalDate | null) {
  return useLiveQuery(async () => {
    if (!from || !to) return undefined;
    const rows = await db().transactions.where("date").between(from, to, true, true).toArray();
    return rows.filter((row) => row.deletedAt === null);
  }, [from, to]);
}

/** Lo que pide la pantalla de Finanzas de un mes (SPEC §10). */
export function useMonthFinance(monthIdValue: string | null) {
  return useLiveQuery(async () => {
    if (!monthIdValue) return undefined;
    const { start, end } = monthRange(monthIdValue);
    const rows = await db().transactions.where("date").between(start, end, true, true).toArray();
    const transactions = rows.filter((row) => row.deletedAt === null);
    return {
      monthId: monthIdValue,
      totals: monthTotals(transactions, monthIdValue),
      byCategory: expensesByCategory(transactions, start, end),
      days: groupByDay(transactions, start, end),
    };
  }, [monthIdValue]);
}
