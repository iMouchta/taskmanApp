import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { AccountFormSheet } from "@/components/finance/AccountFormSheet";
import { QuickEntrySheet } from "@/components/finance/QuickEntrySheet";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { Button, undoToast } from "@/components/ui";
import { useAccountBalances, useFinanceCategories, useMonthFinance } from "@/data/hooks";
import { financeRepo } from "@/data/repos";
import { formatAmount } from "@/domain/money";
import type { Account, FinanceCategory, Transaction } from "@/domain/schemas";
import {
  addDays,
  formatLongDate,
  formatMonth,
  monthId as monthIdOf,
  monthRange,
  type LogicalDate,
} from "@/domain/time";
import { isFlagOn } from "@/lib/search-flags";

export const Route = createFileRoute("/finanzas")({
  // Atajo del manifest: /finanzas?nuevo=1 abre la alta rápida.
  validateSearch: (search: Record<string, unknown>): { nuevo?: true } =>
    isFlagOn(search.nuevo) ? { nuevo: true } : {},
  head: () => ({ meta: [{ title: "Flux — Finanzas" }] }),
  component: FinanzasRoute,
});

function FinanzasRoute() {
  const { nuevo } = Route.useSearch();
  return (
    <AppShell title="Finanzas">
      {(context) => <Finance {...context} openNew={nuevo === true} />}
    </AppShell>
  );
}

function Finance({ settings, today, openNew }: ShellContext & { openNew: boolean }) {
  const [month, setMonth] = useState(() => monthIdOf(today));
  const [entryOpen, setEntryOpen] = useState(openNew);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  const balances = useAccountBalances();
  const categories = useFinanceCategories();
  const finance = useMonthFinance(month);
  const currency = settings.currency;

  if (!balances || !categories || !finance) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Cargando…</p>;
  }

  const accounts = balances.map((entry) => entry.account);
  const total = balances.reduce((sum, entry) => sum + entry.balance, 0);
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const currentMonth = monthIdOf(today);
  const { start } = monthRange(month);
  const previousMonth = monthIdOf(addDays(start, -1));

  return (
    <div className="flex flex-col gap-6 pb-24">
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Cuentas</h2>
          <span className="text-sm tabular-nums text-foreground">
            {formatAmount(total, currency)}
          </span>
        </div>

        {accounts.length === 0 ? (
          <p className="mt-3 text-[11px] text-muted-foreground">
            Aún no hay cuentas. Crea una para empezar a anotar movimientos.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-white/8">
            {balances.map((entry) => (
              <li key={entry.account.id} className="flex items-center gap-3 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(entry.account);
                    setAccountOpen(true);
                  }}
                  className="flex min-h-11 flex-1 items-center justify-between gap-3 text-left"
                >
                  <span className="min-w-0 truncate text-xs text-foreground/90">
                    {entry.account.emoji} {entry.account.name}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {formatAmount(entry.balance, currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            setEditingAccount(null);
            setAccountOpen(true);
          }}
        >
          Nueva cuenta
        </Button>
      </section>

      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Mes anterior"
            onClick={() => setMonth(previousMonth)}
            className="min-h-11 min-w-11 rounded-lg border border-white/10 text-xs text-foreground/80"
          >
            ←
          </button>
          <span className="text-xs text-foreground/90">{formatMonth(month)}</span>
          <button
            type="button"
            aria-label="Mes siguiente"
            disabled={month >= currentMonth}
            onClick={() => setMonth(monthIdOf(addDays(monthRange(month).end, 1)))}
            className="min-h-11 min-w-11 rounded-lg border border-white/10 text-xs text-foreground/80 disabled:opacity-30"
          >
            →
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Total label="Ingresos" value={formatAmount(finance.totals.income, currency)} />
          <Total label="Egresos" value={formatAmount(finance.totals.expense, currency)} />
          <Total label="Neto" value={formatAmount(finance.totals.net, currency)} emphasis />
        </dl>
      </section>

      {finance.byCategory.length > 0 && (
        <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            Egresos por categoría
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {finance.byCategory.map((entry) => (
              <CategoryBar
                key={entry.categoryId ?? "none"}
                category={entry.categoryId ? categoryById.get(entry.categoryId) : undefined}
                amount={entry.amount}
                share={entry.share}
                currency={currency}
              />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          Movimientos
        </h2>

        {finance.days.length === 0 ? (
          <p className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center text-[11px] text-muted-foreground">
            Sin movimientos este mes.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {finance.days.map((day) => (
              <DayGroup
                key={day.date}
                date={day.date}
                net={day.net}
                transactions={day.transactions}
                accounts={accounts}
                categoryById={categoryById}
                currency={currency}
                onEdit={(transaction) => {
                  setEditing(transaction);
                  setEntryOpen(true);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-20 z-20 mx-auto w-full max-w-md px-4">
        <Button
          size="block"
          variant="accent"
          onClick={() => {
            setEditing(null);
            setEntryOpen(true);
          }}
        >
          Nuevo movimiento
        </Button>
      </div>

      {entryOpen && (
        <QuickEntrySheet
          // La clave reinicia el estado interno entre alta y edición.
          key={editing?.id ?? "new"}
          open
          onOpenChange={(open) => {
            setEntryOpen(open);
            if (!open) setEditing(null);
          }}
          today={today}
          accounts={accounts}
          categories={categories}
          currency={currency}
          transaction={editing ?? undefined}
        />
      )}

      {accountOpen && (
        <AccountFormSheet
          key={editingAccount?.id ?? "new-account"}
          open
          onOpenChange={(open) => {
            setAccountOpen(open);
            if (!open) setEditingAccount(null);
          }}
          account={editingAccount ?? undefined}
          currency={currency}
        />
      )}
    </div>
  );
}

function Total({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-lg border border-white/8 py-3">
      <dt className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</dt>
      <dd
        className={`mt-1 text-xs tabular-nums ${emphasis ? "text-foreground" : "text-foreground/80"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function CategoryBar({
  category,
  amount,
  share,
  currency,
}: {
  category?: FinanceCategory;
  amount: number;
  share: number;
  currency: string | null;
}) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="min-w-0 truncate text-foreground/90">
          {category ? `${category.emoji} ${category.name}` : "Sin categoría"}
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {formatAmount(amount, currency)}
        </span>
      </div>
      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/8">
        <div
          className="h-full rounded-full bg-white/25"
          style={{ width: `${Math.max(2, Math.round(share))}%` }}
        />
      </div>
    </li>
  );
}

function DayGroup({
  date,
  net,
  transactions,
  accounts,
  categoryById,
  currency,
  onEdit,
}: {
  date: LogicalDate;
  net: number;
  transactions: Transaction[];
  accounts: Account[];
  categoryById: Map<string, FinanceCategory>;
  currency: string | null;
  onEdit: (transaction: Transaction) => void;
}) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));

  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] text-muted-foreground">{formatLongDate(date)}</span>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {formatAmount(net, currency)}
        </span>
      </div>

      <ul className="mt-2 flex flex-col divide-y divide-white/8">
        {transactions.map((transaction) => {
          const account = accountById.get(transaction.accountId);
          const target = transaction.toAccountId
            ? accountById.get(transaction.toAccountId)
            : undefined;
          const category = transaction.categoryId
            ? categoryById.get(transaction.categoryId)
            : undefined;

          const label =
            transaction.description ??
            (transaction.type === "transfer"
              ? `${account?.name ?? "?"} → ${target?.name ?? "?"}`
              : (category?.name ?? "Sin categoría"));

          return (
            <li key={transaction.id} className="flex items-center gap-2 py-1">
              <button
                type="button"
                onClick={() => onEdit(transaction)}
                className="flex min-h-11 flex-1 items-center justify-between gap-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs text-foreground/90">{label}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    {account?.emoji} {account?.name}
                    {transaction.type !== "transfer" && category && ` · ${category.name}`}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs tabular-nums ${
                    transaction.type === "income" ? "text-accent" : "text-foreground/80"
                  }`}
                >
                  {transaction.type === "expense" ? "−" : transaction.type === "income" ? "+" : ""}
                  {formatAmount(transaction.amount, currency)}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Borrar ${label}`}
                onClick={() => {
                  void financeRepo.removeTransaction(transaction.id).then(() => {
                    undoToast("Movimiento borrado", async () => {
                      await financeRepo.undoRemoveTransaction(transaction.id);
                    });
                  });
                }}
                className="min-h-11 min-w-11 shrink-0 rounded-lg border border-white/10 text-[11px] text-muted-foreground"
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
