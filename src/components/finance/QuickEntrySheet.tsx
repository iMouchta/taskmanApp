import { useState } from "react";

import { Button, Sheet } from "@/components/ui";
import { financeRepo } from "@/data/repos";
import { formatAmountPlain, MINOR_UNITS } from "@/domain/money";
import type { Account, FinanceCategory, Transaction } from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: LogicalDate;
  accounts: Account[];
  categories: FinanceCategory[];
  currency: string | null;
  /** Al editar, el movimiento que se está tocando. */
  transaction?: Transaction;
};

type Kind = Transaction["type"];

const KINDS: Array<{ value: Kind; label: string }> = [
  { value: "expense", label: "Egreso" },
  { value: "income", label: "Ingreso" },
  { value: "transfer", label: "Transfer." },
];

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"];

/**
 * Alta rápida (SPEC §10): teclado grande, tipo, cuenta y categoría a un toque.
 * Lo normal son tres toques: importe, categoría y Guardar.
 */
export function QuickEntrySheet({
  open,
  onOpenChange,
  today,
  accounts,
  categories,
  currency,
  transaction,
}: Props) {
  const [kind, setKind] = useState<Kind>(transaction?.type ?? "expense");
  // El importe se teclea en centavos: cada dígito empuja por la derecha.
  const [cents, setCents] = useState(transaction?.amount ?? 0);
  const [accountId, setAccountId] = useState<string>(
    transaction?.accountId ?? accounts[0]?.id ?? "",
  );
  const [toAccountId, setToAccountId] = useState<string | null>(
    transaction?.toAccountId ?? accounts[1]?.id ?? null,
  );
  const [categoryId, setCategoryId] = useState<string | null>(transaction?.categoryId ?? null);
  const [date, setDate] = useState<LogicalDate>(transaction?.date ?? today);
  const [description, setDescription] = useState(transaction?.description ?? "");
  const [error, setError] = useState<string | null>(null);

  const visibleCategories = categories.filter((category) =>
    kind === "income" ? category.kind === "income" : category.kind === "expense",
  );

  const pressKey = (key: string) => {
    setError(null);
    if (key === "⌫") {
      setCents((value) => Math.floor(value / 10));
      return;
    }
    if (key === ",") return; // el separador es implícito: se teclean centavos
    const digit = Number(key);
    // Tope razonable: 9 999 999,99 evita desbordes por un dedo pegado.
    setCents((value) => Math.min(value * 10 + digit, 999_999_999));
  };

  const save = async () => {
    if (cents <= 0) {
      setError("Escribe un importe mayor que cero.");
      return;
    }
    if (!accountId) {
      setError("Crea una cuenta antes de registrar movimientos.");
      return;
    }
    if (kind === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError("Elige una cuenta de destino distinta.");
      return;
    }

    const draft = {
      type: kind,
      accountId,
      amount: cents,
      date,
      toAccountId: kind === "transfer" ? toAccountId : null,
      categoryId: kind === "transfer" ? null : categoryId,
      description: description.trim() || null,
    };

    if (transaction) await financeRepo.updateTransaction(transaction.id, draft);
    else await financeRepo.addTransaction(draft);

    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={transaction ? "Editar movimiento" : "Nuevo movimiento"}
      description={kind === "transfer" ? "Entre tus cuentas." : "Importe, cuenta y categoría."}
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="block" variant="accent" onClick={() => void save()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex gap-1.5">
          {KINDS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={kind === option.value}
              onClick={() => {
                setKind(option.value);
                setCategoryId(null);
              }}
              className={`min-h-11 flex-1 rounded-lg border text-xs transition ${
                kind === option.value
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-white/10 text-foreground/70"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <p
          aria-live="polite"
          aria-label="Importe"
          className="text-center text-3xl tabular-nums text-foreground"
        >
          {formatAmountPlain(cents)}
          {currency && <span className="ml-2 text-sm text-muted-foreground">{currency}</span>}
        </p>

        <div className="grid grid-cols-3 gap-1.5">
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              aria-label={key === "⌫" ? "Borrar" : key}
              disabled={key === ","}
              onClick={() => pressKey(key)}
              className="min-h-14 rounded-lg border border-white/10 text-base tabular-nums text-foreground/90 transition active:bg-white/5 disabled:opacity-30"
            >
              {key}
            </button>
          ))}
        </div>

        <Chips
          label={kind === "transfer" ? "Desde" : "Cuenta"}
          options={accounts.map((account) => ({
            value: account.id,
            label: `${account.emoji} ${account.name}`,
          }))}
          value={accountId}
          onChange={(value) => setAccountId(value ?? "")}
        />

        {kind === "transfer" ? (
          <Chips
            label="Hacia"
            options={accounts
              .filter((account) => account.id !== accountId)
              .map((account) => ({
                value: account.id,
                label: `${account.emoji} ${account.name}`,
              }))}
            value={toAccountId}
            onChange={setToAccountId}
          />
        ) : (
          <Chips
            label="Categoría"
            options={visibleCategories.map((category) => ({
              value: category.id,
              label: `${category.emoji} ${category.name}`,
            }))}
            value={categoryId}
            onChange={setCategoryId}
            allowNone
          />
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Fecha
            </span>
            <input
              type="date"
              value={date}
              onChange={(event) => setDate((event.target.value || today) as LogicalDate)}
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Nota
            </span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="almuerzo"
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </label>
        </div>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <p className="text-[11px] text-muted-foreground">
          El importe se teclea en {MINOR_UNITS === 100 ? "centavos" : "unidades menores"}: 12,50 son
          las teclas 1, 2, 5, 0.
        </p>
      </div>
    </Sheet>
  );
}

function Chips({
  label,
  options,
  value,
  onChange,
  allowNone,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string | null;
  onChange: (value: string | null) => void;
  allowNone?: boolean;
}) {
  return (
    <div>
      <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">
        {allowNone && (
          <button
            type="button"
            aria-pressed={value === null}
            onClick={() => onChange(null)}
            className={`min-h-11 rounded-lg border px-3 text-xs transition ${
              value === null
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/70"
            }`}
          >
            Sin categoría
          </button>
        )}
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-11 rounded-lg border px-3 text-xs transition ${
              value === option.value
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/70"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
