import { useState } from "react";

import { Button, Sheet, Stepper } from "@/components/ui";
import { rewardsRepo } from "@/data/repos";
import type { Habit, Reward, RewardTier } from "@/domain/schemas";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quitHabits: Habit[];
  reward?: Reward;
};

const DEFAULT_TIERS: RewardTier[] = [
  { minWeekPercent: 70, units: 1 },
  { minWeekPercent: 90, units: 2 },
];

/** Alta y edición de una recompensa: tiers, tope, hábito vinculado y saldo inicial. */
export function RewardFormSheet({ open, onOpenChange, quitHabits, reward }: Props) {
  const [name, setName] = useState(reward?.name ?? "");
  const [emoji, setEmoji] = useState(reward?.emoji ?? "◆");
  const [unitLabel, setUnitLabel] = useState(reward?.unitLabel ?? "unidad");
  const [tiers, setTiers] = useState<RewardTier[]>(reward?.tiers ?? DEFAULT_TIERS);
  const [capped, setCapped] = useState(reward ? reward.maxStock !== null : true);
  const [maxStock, setMaxStock] = useState(reward?.maxStock ?? 6);
  const [linkedHabitId, setLinkedHabitId] = useState<string | null>(reward?.linkedHabitId ?? null);
  const [initialUnits, setInitialUnits] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Ponle un nombre a la recompensa.");
      return;
    }
    const sorted = [...tiers].sort((a, b) => a.minWeekPercent - b.minWeekPercent);
    const payload = {
      name: trimmed,
      emoji,
      unitLabel: unitLabel.trim() || "unidad",
      tiers: sorted,
      maxStock: capped ? maxStock : null,
      linkedHabitId,
    };

    if (reward) {
      await rewardsRepo.update(reward.id, payload);
    } else {
      await rewardsRepo.add({ ...payload, initialUnits });
    }
    onOpenChange(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={reward ? `Editar · ${reward.name}` : "Nueva recompensa"}
      description="Qué te ganas cada semana que cumples."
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
            onChange={(event) => setEmoji(event.target.value.slice(0, 2) || "◆")}
            aria-label="Símbolo"
            className="min-h-11 w-14 rounded-lg border border-white/10 bg-transparent text-center text-lg text-foreground"
          />
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            aria-label="Nombre de la recompensa"
            className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </div>

        <label className="block">
          <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
            Unidad
          </span>
          <input
            value={unitLabel}
            onChange={(event) => setUnitLabel(event.target.value)}
            placeholder="cigarrillo"
            className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </label>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Escalones
          </p>
          <ul className="flex flex-col gap-2">
            {tiers.map((tier, index) => (
              <li key={index} className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">
                  desde
                  <input
                    inputMode="numeric"
                    value={tier.minWeekPercent}
                    aria-label={`Porcentaje del escalón ${index + 1}`}
                    onChange={(event) =>
                      setTiers((previous) =>
                        previous.map((item, position) =>
                          position === index
                            ? { ...item, minWeekPercent: clamp(event.target.value, 0, 100) }
                            : item,
                        ),
                      )
                    }
                    className="min-h-11 w-16 rounded-lg border border-white/10 bg-transparent px-2 text-center text-sm tabular-nums text-foreground"
                  />
                  %
                </label>
                <Stepper
                  label={`Unidades del escalón ${index + 1}`}
                  value={tier.units}
                  min={0}
                  max={99}
                  onChange={(units) =>
                    setTiers((previous) =>
                      previous.map((item, position) =>
                        position === index ? { ...item, units } : item,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() => setTiers((previous) => previous.filter((_, p) => p !== index))}
                  aria-label={`Quitar el escalón ${index + 1}`}
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/50"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </li>
            ))}
          </ul>
          <Button
            className="mt-2"
            variant="outline"
            size="sm"
            onClick={() =>
              setTiers((previous) => [...previous, { minWeekPercent: 100, units: 1 }])
            }
          >
            Añadir escalón
          </Button>
        </div>

        <div>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={capped}
              onChange={(event) => setCapped(event.target.checked)}
              className="size-5 accent-[var(--color-accent)]"
            />
            <span className="text-xs text-foreground/85">Limitar la reserva</span>
          </label>
          {capped && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">Tope de la reserva</span>
              <Stepper
                label="Tope de la reserva"
                value={maxStock}
                min={1}
                max={99}
                onChange={setMaxStock}
              />
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Cubre un hábito malo
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={linkedHabitId === null}
              onClick={() => setLinkedHabitId(null)}
              className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                linkedHabitId === null
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-white/10 text-foreground/70"
              }`}
            >
              Ninguno
            </button>
            {quitHabits.map((habit) => (
              <button
                key={habit.id}
                type="button"
                aria-pressed={linkedHabitId === habit.id}
                onClick={() => setLinkedHabitId(habit.id)}
                className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                  linkedHabitId === habit.id
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                {habit.emoji} {habit.name}
              </button>
            ))}
          </div>
        </div>

        {!reward && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">Saldo inicial</span>
            <Stepper
              label="Saldo inicial"
              value={initialUnits}
              min={0}
              max={99}
              onChange={setInitialUnits}
            />
          </div>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}

function clamp(raw: string, min: number, max: number): number {
  const parsed = Number(raw.replace(/\D/gu, ""));
  if (!Number.isFinite(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}
