import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { FallSheet } from "@/components/habits/FallSheet";
import { HabitFormSheet } from "@/components/habits/HabitFormSheet";
import { HabitLogSheet } from "@/components/habits/HabitLogSheet";
import { DayDetail } from "@/components/heatmap/DayDetail";
import { Heatmap } from "@/components/heatmap/Heatmap";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { Button, Sheet, undoToast } from "@/components/ui";
import {
  useHabitDayScores,
  useHabitRate,
  useHabits,
  useHabitStreak,
  useQuitMetrics,
  useRoutines,
  useWeekdayPerformance,
} from "@/data/hooks";
import { habitsRepo, logsRepo } from "@/data/repos";
import { recloseWeekOf } from "@/data/weeklyClose";
import { habitArchivedDate, habitStartDate, orderedVersions, versionAt } from "@/domain/habits";
import type { Habit, HabitLog } from "@/domain/schemas";
import { addDays, formatLongDate, type LogicalDate } from "@/domain/time";
import { db } from "@/data/db";
import { useLiveQuery } from "dexie-react-hooks";

export const Route = createFileRoute("/habitos/$id")({
  head: () => ({ meta: [{ title: "Flux — Hábito" }] }),
  component: HabitRoute,
});

const HISTORY_DAYS = 118;
const WEEKDAY_LABELS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

function HabitRoute() {
  const { id } = Route.useParams();
  return <AppShell title="Hábito">{(context) => <HabitDetail id={id} {...context} />}</AppShell>;
}

function HabitDetail({ id, time, today }: ShellContext & { id: string }) {
  const habits = useHabits();
  const routines = useRoutines();
  const habit = habits?.find((candidate) => candidate.id === id) ?? null;

  const scores = useHabitDayScores(id, addDays(today, -HISTORY_DAYS), today, time);
  const streak = useHabitStreak(id, today, time);
  const rate30 = useHabitRate(id, addDays(today, -29), today, time);
  const rate90 = useHabitRate(id, addDays(today, -89), today, time);
  const weekdays = useWeekdayPerformance(id, addDays(today, -89), today, time);
  const metrics = useQuitMetrics(id, today, time);
  const logs = useHabitLogs(id);

  const [selected, setSelected] = useState<LogicalDate | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [fallOpen, setFallOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (habits === undefined) {
    return <p className="text-xs text-muted-foreground">Cargando…</p>;
  }

  if (!habit) {
    return (
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center">
        <p className="text-sm text-foreground">Este hábito ya no existe.</p>
        <Link
          to="/habitos"
          className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-white/10 px-4 text-sm text-foreground"
        >
          Volver a Hábitos
        </Link>
      </section>
    );
  }

  const isQuit = habit.polarity === "quit";
  const version = versionAt(habit, today) ?? orderedVersions(habit).at(-1)!;
  const archivedOn = habitArchivedDate(habit, time);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-lg font-semibold text-foreground">
          <span className="mr-2 text-foreground/55" aria-hidden="true">
            {habit.emoji}
          </span>
          {habit.name}
        </h1>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {describeVersion(habit, today)} · desde {habitStartDate(habit)}
          {archivedOn ? ` · archivado el ${archivedOn}` : ""}
        </p>
      </header>

      <section className="grid grid-cols-3 gap-2">
        {isQuit ? (
          <>
            <Stat label="Días limpios" value={`${metrics?.cleanDays ?? 0}`} accent />
            <Stat label="Control" value={`${metrics?.controlDays ?? 0}d`} />
            <Stat
              label="Última caída"
              value={
                metrics?.daysSinceLastFall === null || metrics === undefined
                  ? "—"
                  : `${metrics.daysSinceLastFall}d`
              }
            />
          </>
        ) : (
          <>
            <Stat label="Racha" value={`${streak?.current ?? 0}d`} accent />
            <Stat label="Mejor" value={`${streak?.best ?? 0}d`} />
            <Stat
              label="30 días"
              value={rate30?.rate === null || rate30 === undefined ? "—" : `${Math.round(rate30.rate)} %`}
            />
          </>
        )}
      </section>

      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          Historial
        </h2>
        <Heatmap days={scores ?? []} selected={selected} onSelect={setSelected} />
        {selected && (
          <div className="mt-3">
            <DayDetail date={selected} settings={time} />
          </div>
        )}
      </section>

      {!isQuit && weekdays && (
        <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            Por día de la semana
          </h2>
          <ul className="flex items-end justify-between gap-1">
            {weekdays.map((bucket, index) => (
              <li key={bucket.weekday} className="flex w-9 flex-col items-center gap-1">
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {bucket.rate === null ? "—" : `${Math.round(bucket.rate)}`}
                </span>
                <span
                  className="w-full rounded-[2px] bg-accent/70"
                  style={{ height: `${Math.max(2, (bucket.rate ?? 0) * 0.4)}px` }}
                  aria-hidden="true"
                />
                <span className="text-[10px] uppercase text-muted-foreground">
                  {WEEKDAY_LABELS[index]}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">
            90 días · {rate90?.rate === null || rate90 === undefined ? "—" : `${Math.round(rate90.rate)} %`} de cumplimiento.
          </p>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          {isQuit ? "Caídas" : "Registros"}
        </h2>
        {logs === undefined ? (
          <p className="text-xs text-muted-foreground">Cargando…</p>
        ) : logs.length === 0 ? (
          <p className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-6 text-center text-xs text-muted-foreground">
            Todavía no hay {isQuit ? "caídas" : "registros"}.
          </p>
        ) : (
          <ul className="space-y-2">
            {logs.slice(0, 30).map((log) => (
              <LogRow key={log.id} log={log} habit={habit} today={today} />
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <Button
          size="block"
          variant="accent"
          onClick={() => (isQuit ? setFallOpen(true) : setLogOpen(true))}
        >
          {isQuit ? "Registrar caída" : "Registrar"}
        </Button>
        <Button size="block" variant="outline" onClick={() => setEditOpen(true)}>
          Editar
        </Button>
        <Button
          size="block"
          variant="outline"
          onClick={() => {
            void (archivedOn ? habitsRepo.unarchive(habit.id) : habitsRepo.archive(habit.id));
          }}
        >
          {archivedOn ? "Desarchivar" : "Archivar"}
        </Button>
        <Button size="block" variant="destructive" onClick={() => setDeleteOpen(true)}>
          Eliminar
        </Button>
      </section>

      {editOpen && (
        <HabitFormSheet
          open={editOpen}
          onOpenChange={setEditOpen}
          today={today}
          routines={routines ?? []}
          habit={habit}
        />
      )}
      {logOpen && (
        <HabitLogSheet
          habit={habit}
          date={today}
          today={today}
          open={logOpen}
          onOpenChange={setLogOpen}
        />
      )}
      {fallOpen && (
        <FallSheet habit={habit} today={today} open={fallOpen} onOpenChange={setFallOpen} />
      )}
      <DeleteSheet
        habit={habit}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        version={version.measure.kind}
      />
    </div>
  );
}

function describeVersion(habit: Habit, today: LogicalDate): string {
  const version = versionAt(habit, today) ?? orderedVersions(habit).at(-1)!;
  const schedule =
    version.schedule.type === "daily"
      ? "diaria"
      : version.schedule.type === "weekdays"
        ? `${version.schedule.days.length} días por semana`
        : `${version.schedule.times} veces por semana`;
  const measure =
    version.measure.kind === "check"
      ? "sí/no"
      : version.measure.kind === "duration"
        ? `${version.measure.targetMin} min`
        : `${version.measure.target} ${version.measure.unit}`;
  return `${schedule} · ${measure} · peso ${version.difficulty * 10}`;
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p
        className={`mt-1 font-display text-xl tracking-[0.04em] ${
          accent ? "text-accent" : "text-foreground"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function LogRow({ log, habit, today }: { log: HabitLog; habit: Habit; today: LogicalDate }) {
  const version = versionAt(habit, log.date);
  const unit =
    version?.measure.kind === "duration"
      ? "min"
      : version?.measure.kind === "count"
        ? version.measure.unit
        : "";

  const remove = async () => {
    const removed = await logsRepo.remove(log.id);
    if (!removed) return;
    await recloseWeekOf({ date: log.date, today });
    undoToast("Registro eliminado", async () => {
      await logsRepo.add(
        { habitId: log.habitId, date: log.date, value: log.value, id: log.id },
        log.date,
      );
      await recloseWeekOf({ date: log.date, today });
    });
  };

  return (
    <li className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-foreground/85 first-letter:uppercase">
          {formatLongDate(log.date)}
        </span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">
          {log.value} {unit}
          {log.coveredUnits > 0 ? ` · ${log.coveredUnits} con reserva` : ""}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void remove()}
        aria-label={`Eliminar el registro del ${formatLongDate(log.date)}`}
        className="grid size-11 place-items-center rounded-lg text-foreground/50"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}

function DeleteSheet({
  habit,
  open,
  onOpenChange,
  version,
}: {
  habit: Habit;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  version: string;
}) {
  const navigate = useNavigate();

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Eliminar ${habit.name}`}
      description="Se borrará también su historial y sus puntajes."
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            size="block"
            variant="destructive"
            onClick={() => {
              void habitsRepo.remove(habit.id).then(() => {
                undoToast("Hábito eliminado", async () => {
                  await habitsRepo.undoRemove(habit.id);
                });
                void navigate({ to: "/habitos" });
              });
            }}
          >
            Eliminar
          </Button>
        </div>
      }
    >
      <p className="text-xs leading-relaxed text-foreground/80">
        Si solo quieres dejar de verlo, archívalo: así conserva su historial y los puntajes de los
        días en que estuvo activo.
      </p>
      <p className="mt-3 text-[11px] text-muted-foreground">Medida actual: {version}.</p>
    </Sheet>
  );
}

/** Registros de un hábito, del más reciente al más antiguo. */
function useHabitLogs(habitId: string): HabitLog[] | undefined {
  return useLiveQuery(async () => {
    const logs = await db().habit_logs.where("habitId").equals(habitId).toArray();
    return logs
      .filter((log) => log.deletedAt === null)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.occurredAt - a.occurredAt));
  }, [habitId]);
}
