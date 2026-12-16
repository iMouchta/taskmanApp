import { useState } from "react";

import { Button, Sheet } from "@/components/ui";
import { financeRepo } from "@/data/repos";
import { formatAmountPlain, parseAmount } from "@/domain/money";
import type { Account } from "@/domain/schemas";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: Account;
  currency: string | null;
};

const KINDS: Array<{ value: Account["kind"]; label: string }> = [
  { value: "cash", label: "Efectivo" },
  { value: "bank", label: "Banco" },
  { value: "wallet", label: "Billetera" },
];

/** Alta y edición de una cuenta (SPEC §10). */
export function AccountFormSheet({ open, onOpenChange, account, currency }: Props) {
  const [name, setName] = useState(account?.name ?? "");
  const [emoji, setEmoji] = useState(account?.emoji ?? "▣");
  const [kind, setKind] = useState<Account["kind"]>(account?.kind ?? "cash");
  const [initial, setInitial] = useState(
    account ? formatAmountPlain(account.initialBalance) : "",
  );
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Ponle un nombre a la cuenta.");
      return;
    }
    // Un campo vacío es saldo cero, no un error.
    const initialBalance = initial.trim() === "" ? 0 : parseAmount(initial);
    if (initialBalance === null) {
      setError("El saldo inicial no se entiende. Prueba con 1250,00.");
      return;
    }

    if (account) {
      await financeRepo.updateAccount(account.id, {
        name: trimmed,
        emoji,
        kind,
        initialBalance,
      });
    } else {
      await financeRepo.addAccount({ name: trimmed, emoji, kind, initialBalance });
    }
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={account ? `Editar · ${account.name}` : "Nueva cuenta"}
      description="Nombre, tipo y saldo inicial."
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
        <div className="flex gap-2">
          <input
            value={emoji}
            onChange={(event) => setEmoji(event.target.value.slice(0, 2) || "▣")}
            aria-label="Símbolo"
            className="min-h-11 w-14 rounded-lg border border-white/10 bg-transparent text-center text-lg text-foreground"
          />
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            aria-label="Nombre de la cuenta"
            className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">Tipo</p>
          <div className="flex gap-1.5">
            {KINDS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={kind === option.value}
                onClick={() => setKind(option.value)}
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
        </div>

        <label className="block">
          <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
            Saldo inicial {currency && `(${currency})`}
          </span>
          <input
            inputMode="decimal"
            value={initial}
            onChange={(event) => setInitial(event.target.value)}
            placeholder="0,00"
            className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground"
          />
        </label>

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}
