import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { RewardFormSheet } from "@/components/rewards/RewardFormSheet";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { Button, Sheet, undoToast } from "@/components/ui";
import { useHabits, useLedger, useRewardStates, useWeekScore } from "@/data/hooks";
import type { RewardState } from "@/data/hooks";
import { rewardsRepo } from "@/data/repos";
import { nextTier, sortedTiers, unitsForPercent } from "@/domain/rewards";
import type { Reward, RewardLedgerEntry } from "@/domain/schemas";
import { weekId as weekIdOf, weekRange } from "@/domain/time";

export const Route = createFileRoute("/recompensas")({
  head: () => ({ meta: [{ title: "Flux — Recompensas" }] }),
  component: RewardsRoute,
});

function RewardsRoute() {
  return <AppShell title="Recompensas">{(context) => <Rewards {...context} />}</AppShell>;
}

function Rewards({ time, today }: ShellContext) {
  const states = useRewardStates();
  const habits = useHabits();
  const week = useWeekScore(weekIdOf(today), time);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Reward | null>(null);

  const quitHabits = (habits ?? []).filter((habit) => habit.polarity === "quit");
  const percent = week?.percent ?? null;
  const list = states ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          Esta semana
        </h2>
        <p className="mt-2 font-display text-3xl tracking-[0.04em] text-foreground">
          {percent === null ? "—" : `${Math.round(percent)} %`}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Lo que ganes se suma el lunes, al cerrar la semana.
        </p>
      </section>

      {list.length === 0 ? (
        <section className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center">
          <p className="text-xs text-muted-foreground">
            Sin recompensas todavía. Elige algo que te guste y gánatelo cada semana.
          </p>
        </section>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((state) => (
            <RewardCard
              key={state.reward.id}
              state={state}
              weekPercent={percent}
              onEdit={() => setEditing(state.reward)}
            />
          ))}
        </ul>
      )}

      <Button size="block" variant="accent" onClick={() => setCreating(true)}>
        Nueva recompensa
      </Button>

      {creating && (
        <RewardFormSheet open={creating} onOpenChange={setCreating} quitHabits={quitHabits} />
      )}
      {editing && (
        <RewardFormSheet
          open={editing !== null}
          onOpenChange={(open) => !open && setEditing(null)}
          quitHabits={quitHabits}
          reward={editing}
        />
      )}
    </div>
  );
}

function RewardCard({
  state,
  weekPercent,
  onEdit,
}: {
  state: RewardState;
  weekPercent: number | null;
  onEdit: () => void;
}) {
  const { reward, balance } = state;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const earning = unitsForPercent(reward.tiers, weekPercent);
  const next = nextTier(reward.tiers, weekPercent);
  const plural = (units: number) => `${reward.unitLabel}${units === 1 ? "" : "s"}`;

  return (
    <li className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-foreground">
            <span className="mr-2 text-foreground/55" aria-hidden="true">
              {reward.emoji}
            </span>
            {reward.name}
          </h3>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {sortedTiers(reward.tiers)
              .map((tier) => `${tier.minWeekPercent} % → ${tier.units}`)
              .join(" · ")}
            {reward.maxStock !== null ? ` · tope ${reward.maxStock}` : " · sin tope"}
          </p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${reward.name}`}
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/10 text-foreground/70"
        >
          <span aria-hidden="true">⋯</span>
        </button>
      </header>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Reserva</p>
          <p
            className={`font-display text-4xl tracking-[0.04em] ${
              balance < 0 ? "text-destructive" : "text-accent"
            }`}
          >
            {balance}
          </p>
          {balance < 0 && (
            <p className="text-[11px] text-destructive">
              Debes {Math.abs(balance)} {plural(Math.abs(balance))}: se descuenta del próximo.
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Con el ritmo de hoy
          </p>
          <p className="text-sm text-foreground/90">
            +{earning} {plural(earning)}
          </p>
          {next && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {Math.round(next.missingPercent)} % más → {next.tier.units}
            </p>
          )}
        </div>
      </div>

      {state.replay.lost > 0 && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          Se perdieron {state.replay.lost} {plural(state.replay.lost)} por tener la reserva llena.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {reward.linkedHabitId === null ? (
          <Button
            variant="outline"
            size="sm"
            disabled={balance <= 0}
            onClick={() => {
              void rewardsRepo.redeem(reward, 1).then((entry) => {
                undoToast(`Usaste 1 ${reward.unitLabel}`, async () => {
                  await rewardsRepo.removeEntry(entry.id);
                });
              });
            }}
          >
            Usar 1
          </Button>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Se usa al registrar una caída del hábito vinculado.
          </p>
        )}
        <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
          Historial
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(true)}>
          Eliminar
        </Button>
      </div>

      {historyOpen && (
        <LedgerSheet reward={reward} open={historyOpen} onOpenChange={setHistoryOpen} />
      )}

      <Sheet
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Eliminar ${reward.name}`}
        description="Se va con su historial; puedes deshacerlo enseguida."
        footer={
          <div className="flex gap-2">
            <Button size="block" variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button
              size="block"
              variant="destructive"
              onClick={() => {
                setDeleteOpen(false);
                void rewardsRepo.remove(reward.id).then(() => {
                  undoToast("Recompensa eliminada", async () => {
                    await rewardsRepo.undoRemove(reward.id);
                  });
                });
              }}
            >
              Eliminar
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-foreground/80">
          Si solo quieres pausarla, edítala y quítale los escalones: así conserva la reserva.
        </p>
      </Sheet>
    </li>
  );
}

function LedgerSheet({
  reward,
  open,
  onOpenChange,
}: {
  reward: Reward;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const entries = useLedger(reward.id);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Historial · ${reward.name}`}
      description="Lo ganado, lo usado y los ajustes."
    >
      {entries === undefined ? (
        <p className="text-xs text-muted-foreground">Cargando…</p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">Todavía no hay movimientos.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/8 px-3 py-2"
            >
              <span className="min-w-0">
                <span className="block text-xs text-foreground/85">{describe(entry, reward)}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {entry.note ?? formatWhen(entry)}
                </span>
              </span>
              <span
                className={`shrink-0 text-sm tabular-nums ${
                  entry.kind === "redeem" ? "text-muted-foreground" : "text-accent"
                }`}
              >
                {entry.kind === "redeem" ? "−" : "+"}
                {Math.abs(entry.units)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function describe(entry: RewardLedgerEntry, reward: Reward): string {
  if (entry.kind === "grant") return `Semana ${entry.weekId}`;
  if (entry.kind === "redeem") {
    return entry.habitLogId ? "Usada en una caída" : `Usada · ${reward.unitLabel}`;
  }
  return "Ajuste";
}

function formatWhen(entry: RewardLedgerEntry): string {
  if (entry.kind === "grant" && entry.weekId) {
    const { start, end } = weekRange(entry.weekId);
    return `${start} → ${end}`;
  }
  return new Date(entry.occurredAt).toLocaleDateString("es", {
    day: "numeric",
    month: "long",
  });
}
