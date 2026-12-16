import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { Button, Sheet, SortableList, undoToast } from "@/components/ui";
import { useHabits, useRoutines } from "@/data/hooks";
import { habitsRepo, routinesRepo } from "@/data/repos";
import type { Block, Habit, Routine } from "@/domain/schemas";

export const Route = createFileRoute("/rutinas")({
  head: () => ({ meta: [{ title: "Flux — Rutinas" }] }),
  component: RoutinesRoute,
});

const BLOCKS: Array<{ value: Block; label: string }> = [
  { value: "morning", label: "Mañana" },
  { value: "afternoon", label: "Tarde" },
  { value: "night", label: "Noche" },
];

function RoutinesRoute() {
  return <AppShell title="Rutinas">{() => <Routines />}</AppShell>;
}

function Routines() {
  const routines = useRoutines();
  const habits = useHabits();
  const [editing, setEditing] = useState<Routine | null>(null);
  const [creating, setCreating] = useState(false);

  const list = routines ?? [];
  const all = habits ?? [];

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Las rutinas agrupan hábitos por franja del día. En Hoy se muestra primero la del bloque
        actual.
      </p>

      <SortableList
        items={list}
        getKey={(routine) => routine.id}
        getLabel={(routine) => routine.name}
        onReorder={(ids) => routinesRepo.reorder(ids)}
        itemClassName="items-start p-0 px-1 py-1"
        renderItem={(routine) => (
          <RoutineCard
            routine={routine}
            habits={all.filter((habit) => habit.routineId === routine.id)}
            onEdit={() => setEditing(routine)}
          />
        )}
      />

      <LooseHabits habits={all.filter((habit) => habit.routineId === null)} routines={list} />

      <Button size="block" variant="accent" onClick={() => setCreating(true)}>
        Nueva rutina
      </Button>

      {creating && (
        <RoutineFormSheet open={creating} onOpenChange={setCreating} />
      )}
      {editing && (
        <RoutineFormSheet
          open={editing !== null}
          onOpenChange={(value) => !value && setEditing(null)}
          routine={editing}
        />
      )}
    </div>
  );
}

function RoutineCard({
  routine,
  habits,
  onEdit,
}: {
  routine: Routine;
  habits: Habit[];
  onEdit: () => void;
}) {
  return (
    <div className="p-2">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {BLOCKS.find((block) => block.value === routine.block)?.label}
            {routine.startTime ? ` · ${routine.startTime}` : ""}
          </p>
          <h2 className="mt-1 truncate text-sm font-semibold text-foreground">
            <span className="mr-2 text-foreground/55" aria-hidden="true">
              {routine.emoji}
            </span>
            {routine.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${routine.name}`}
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/10 text-foreground/70"
        >
          <span aria-hidden="true">⋯</span>
        </button>
      </header>

      {habits.length === 0 ? (
        <p className="mt-3 text-[11px] text-muted-foreground">
          Sin hábitos todavía. Asígnalos al editar cada hábito.
        </p>
      ) : (
        <SortableList
          className="mt-3"
          items={habits}
          getKey={(habit) => habit.id}
          getLabel={(habit) => `${habit.name} dentro de ${routine.name}`}
          onReorder={(ids) => habitsRepo.reorder(ids)}
          itemClassName="py-1"
          renderItem={(habit) => (
            <span className="block truncate text-xs text-foreground/85">
              <span className="mr-2 text-foreground/55" aria-hidden="true">
                {habit.emoji}
              </span>
              {habit.name}
            </span>
          )}
        />
      )}
    </div>
  );
}

function LooseHabits({ habits, routines }: { habits: Habit[]; routines: Routine[] }) {
  if (habits.length === 0) return null;

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Sin rutina</h2>
      <ul className="mt-3 space-y-2">
        {habits.map((habit) => (
          <li key={habit.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-foreground/85">
              <span className="mr-2 text-foreground/55" aria-hidden="true">
                {habit.emoji}
              </span>
              {habit.name}
            </span>
            <select
              aria-label={`Rutina de ${habit.name}`}
              value=""
              onChange={(event) => {
                const value = event.target.value;
                if (value) void habitsRepo.update(habit.id, { routineId: value });
              }}
              className="min-h-11 rounded-lg border border-white/10 bg-card px-2 text-xs text-foreground"
            >
              <option value="">Asignar…</option>
              {routines.map((routine) => (
                <option key={routine.id} value={routine.id}>
                  {routine.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoutineFormSheet({
  open,
  onOpenChange,
  routine,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routine?: Routine;
}) {
  const [name, setName] = useState(routine?.name ?? "");
  const [emoji, setEmoji] = useState(routine?.emoji ?? "◐");
  const [block, setBlock] = useState<Block>(routine?.block ?? "morning");
  const [startTime, setStartTime] = useState(routine?.startTime ?? "");

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const time = startTime.trim() === "" ? null : startTime;

    if (routine) {
      await routinesRepo.update(routine.id, { name: trimmed, emoji, block, startTime: time });
    } else {
      await routinesRepo.add({ name: trimmed, emoji, block, tone: "cyan", startTime: time });
    }
    onOpenChange(false);
  };

  const remove = async () => {
    if (!routine) return;
    await routinesRepo.remove(routine.id);
    onOpenChange(false);
    undoToast("Rutina eliminada", async () => {
      await routinesRepo.undoRemove(routine.id);
    });
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={routine ? `Editar · ${routine.name}` : "Nueva rutina"}
      description="Nombre, símbolo, franja del día y hora opcional."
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
            onChange={(event) => setEmoji(event.target.value.slice(0, 2) || "◐")}
            aria-label="Símbolo"
            className="min-h-11 w-14 rounded-lg border border-white/10 bg-transparent text-center text-lg text-foreground"
          />
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            aria-label="Nombre de la rutina"
            className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">Franja</p>
          <div className="flex gap-1.5">
            {BLOCKS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={block === option.value}
                onClick={() => setBlock(option.value)}
                className={`min-h-11 flex-1 rounded-lg border text-xs transition ${
                  block === option.value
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
            Hora (opcional)
          </span>
          <input
            type="time"
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground"
          />
        </label>

        {routine && (
          <Button variant="destructive" size="block" onClick={() => void remove()}>
            Eliminar rutina
          </Button>
        )}
      </div>
    </Sheet>
  );
}
