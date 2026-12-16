import type {
  Account,
  AccountKind,
  FinanceCategory,
  FinanceCategoryKind,
  Transaction,
  TransactionType,
} from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";

import { db as defaultDb } from "../db";
import { all, byOrder, create, get, nextOrder, patch, type RepoContext, restore, softDelete } from "./base";

/* -------------------------------------------------------------------------- */
/* Cuentas                                                                      */
/* -------------------------------------------------------------------------- */

export async function accounts(context?: RepoContext): Promise<Account[]> {
  return byOrder(await all<Account>("accounts", context));
}

export async function addAccount(
  draft: {
    name: string;
    kind: AccountKind;
    emoji: string;
    initialBalance?: number;
    id?: string;
    order?: number;
  },
  context?: RepoContext,
): Promise<Account> {
  const existing = await all<Account>("accounts", context);
  return create<Account>(
    "accounts",
    {
      id: draft.id,
      name: draft.name,
      kind: draft.kind,
      emoji: draft.emoji,
      initialBalance: draft.initialBalance ?? 0,
      archivedAt: null,
      order: draft.order ?? nextOrder(existing),
    },
    context,
  );
}

export function updateAccount(
  id: string,
  changes: Partial<Pick<Account, "name" | "kind" | "emoji" | "initialBalance" | "order" | "archivedAt">>,
  context?: RepoContext,
): Promise<Account | null> {
  return patch<Account>("accounts", id, changes, context);
}

export function removeAccount(id: string, context?: RepoContext): Promise<Account | null> {
  return softDelete<Account>("accounts", id, context);
}

export function undoRemoveAccount(id: string, context?: RepoContext): Promise<Account | null> {
  return restore<Account>("accounts", id, context);
}

/* -------------------------------------------------------------------------- */
/* Categorías de finanzas                                                       */
/* -------------------------------------------------------------------------- */

export async function categories(
  kind?: FinanceCategoryKind,
  context?: RepoContext,
): Promise<FinanceCategory[]> {
  const list = await all<FinanceCategory>("finance_categories", context);
  return kind === undefined ? list : list.filter((category) => category.kind === kind);
}

export function addCategory(
  draft: { name: string; emoji: string; kind: FinanceCategoryKind; id?: string },
  context?: RepoContext,
): Promise<FinanceCategory> {
  return create<FinanceCategory>("finance_categories", draft, context);
}

export function updateCategory(
  id: string,
  changes: Partial<Pick<FinanceCategory, "name" | "emoji" | "kind">>,
  context?: RepoContext,
): Promise<FinanceCategory | null> {
  return patch<FinanceCategory>("finance_categories", id, changes, context);
}

export function removeCategory(id: string, context?: RepoContext): Promise<FinanceCategory | null> {
  return softDelete<FinanceCategory>("finance_categories", id, context);
}

/* -------------------------------------------------------------------------- */
/* Movimientos                                                                  */
/* -------------------------------------------------------------------------- */

export async function transactions(context?: RepoContext): Promise<Transaction[]> {
  return all<Transaction>("transactions", context);
}

export function findTransaction(id: string, context?: RepoContext): Promise<Transaction | null> {
  return get<Transaction>("transactions", id, context);
}

export async function transactionsInRange(
  from: LogicalDate,
  to: LogicalDate,
  context?: RepoContext,
): Promise<Transaction[]> {
  const database = context?.database ?? defaultDb();
  const rows = await database.transactions.where("date").between(from, to, true, true).toArray();
  return rows.filter((row) => row.deletedAt === null);
}

export type TransactionDraft = {
  type: TransactionType;
  accountId: string;
  /** En unidades menores (centavos): el dinero siempre es entero. */
  amount: number;
  date: LogicalDate;
  toAccountId?: string | null;
  categoryId?: string | null;
  description?: string | null;
  id?: string;
};

export function addTransaction(
  draft: TransactionDraft,
  context?: RepoContext,
): Promise<Transaction> {
  const isTransfer = draft.type === "transfer";
  return create<Transaction>(
    "transactions",
    {
      id: draft.id,
      type: draft.type,
      accountId: draft.accountId,
      toAccountId: isTransfer ? (draft.toAccountId ?? null) : null,
      amount: draft.amount,
      categoryId: isTransfer ? null : (draft.categoryId ?? null),
      date: draft.date,
      description: draft.description ?? null,
    },
    context,
  );
}

export function updateTransaction(
  id: string,
  changes: Partial<Omit<Transaction, "id" | "createdAt" | "updatedAt" | "deletedAt">>,
  context?: RepoContext,
): Promise<Transaction | null> {
  return patch<Transaction>("transactions", id, changes, context);
}

export function removeTransaction(id: string, context?: RepoContext): Promise<Transaction | null> {
  return softDelete<Transaction>("transactions", id, context);
}

export function undoRemoveTransaction(
  id: string,
  context?: RepoContext,
): Promise<Transaction | null> {
  return restore<Transaction>("transactions", id, context);
}
