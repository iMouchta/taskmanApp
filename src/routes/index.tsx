import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { FallSheet } from "@/components/habits/FallSheet";
import { HabitDayRow } from "@/components/habits/HabitDayRow";
import { HabitLogSheet } from "@/components/habits/HabitLogSheet";
import { QuitHabitRow } from "@/components/habits/QuitHabitRow";
import { RestDaySheet } from "@/components/habits/RestDaySheet";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { TaskDetailSheet } from "@/components/tasks/TaskDetailSheet";
import { TaskRow } from "@/components/tasks/TaskRow";
import { Button, Sheet } from "@/components/ui";
import {
  useCategories,
  useHabitsForDay,
  useNow,
  useRestDays,
  useRoutines,
  useTaskViews,
} from "@/data/hooks";
import type { HabitDayState } from "@/data/hooks";
import { blockAt } from "@/domain/habits";
import type { Block, Category, Habit, Routine, Task } from "@/domain/schemas";
import { timeOfDay, type LogicalDate } from "@/domain/time";
import { isFlagOn } from "@/lib/search-flags";

export const Route = createFileRoute("/")({
  // Atajo del manifest: /?caida=1 abre directamente la hoja de caída.
  validateSearch: (search: Record<string, unknown>): { caida?: true } =>
    isFlagOn(search.caida) ? { caida: true } : {},
  head: () => ({
    meta: [
      { title: "Flux — Hoy" },
      {
        name: "description",
        content: "Hábitos, recompensas, tareas y finanzas. Uso personal, sin conexión.",
      },
    ],
  }),
  component: TodayRoute,
});

function TodayRoute() {
  const { caida } = Route.useSearch();
  return <AppShell>{(context) => <Today {...context} openFall={caida === true} />}</AppShell>;
}

const BLOCK_LABEL: Record<Block, string> = {
  morning: "Mañana",
  afternoon: "Tarde",
  night: "Noche",
};

function Today({ settings, time, today, openFall }: ShellContext & { openFall: boolean }) {
  const states = useHabitsForDay(today, time);
  const routines = useRoutines();
  const restDays = useRestDays();
  const views = useTaskViews(today);
  const categories = useCategories();
  const now = useNow(60_000);

  const [restOpen, setRestOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [fallHabit, setFallHabit] = useState<Habit | null>(null);

  const isRest = (restDays ?? []).some((day) => day.date === today);
  const currentBlock = blockAt(timeOfDay(now, time.timezone), settings.blockBounds);

  const builds = (states ?? []).filter((state) => state.habit.polarity === "build");
  const quits = (states ?? []).filter((state) => state.habit.polarity === "quit");

  // El atajo abre la caída del primer hábito malo en cuanto hay datos.
  const shortcutHabit = openFall && fallHabit === null ? (quits[0]?.habit ?? null) : null;

  const nowRoutine = (routines ?? []).find((routine) => routine.block === currentBlock) ?? null;
  const nowStates = nowRoutine
    ? builds.filter((state) => state.habit.routineId === nowRoutine.id)
    : [];
  const restStates = builds.filter(
    (state) => !nowRoutine || state.habit.routineId !== nowRoutine.id,
  );

  return (
    <div className="flex flex-col gap-6">
      {isRest && (
        <p className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-muted-foreground">
          Día de descanso: los hábitos buenos no cuentan hoy. Los malos sí.
        </p>
      )}

      {nowRoutine && nowStates.length > 0 && (
        <section>
          <SectionTitle
            label="Ahora"
            hint={`${nowRoutine.emoji} ${nowRoutine.name} · ${BLOCK_LABEL[nowRoutine.block]}`}
          />
          <ul className="space-y-2">
            {nowStates.map((state) => (
              <HabitDayRow key={state.habit.id} state={state} date={today} today={today} />
            ))}
          </ul>
        </section>
      )}

      <HabitsByRoutine
        states={restStates}
        routines={routines ?? []}
        today={today}
        heading={nowRoutine && nowStates.length > 0 ? "Resto de hoy" : "Hábitos de hoy"}
      />

      {quits.length > 0 && (
        <section>
          <SectionTitle label="Hábitos malos" hint="anotar también cuenta" />
          <ul className="space-y-2">
            {quits.map((state) => (
              <QuitHabitRow
                key={state.habit.id}
                habit={state.habit}
                today={today}
                settings={time}
                unitsToday={state.value}
              />
            ))}
          </ul>
        </section>
      )}

      <TodayTasks
        tasks={views?.today ?? []}
        loading={views === undefined}
        today={today}
        nowTime={timeOfDay(now, time.timezone)}
        categories={categories ?? []}
      />

      <section className="flex flex-col gap-2">
        <Link
          to="/revision"
          className="flex min-h-12 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
        >
          Revisión rápida
        </Link>
        <div className="flex gap-2">
          <Button size="block" variant="outline" onClick={() => setRestOpen(true)}>
            {isRest ? "Quitar descanso" : "Día de descanso"}
          </Button>
          <Button size="block" variant="outline" onClick={() => setAddOpen(true)}>
            + Añadir
          </Button>
        </div>
      </section>

      {(fallHabit ?? shortcutHabit) && (
        <FallSheet
          habit={(fallHabit ?? shortcutHabit)!}
          today={today}
          open
          onOpenChange={(open) => {
            if (!open) setFallHabit(null);
          }}
        />
      )}

      <RestDaySheet
        today={today}
        quotaPerMonth={settings.restDaysPerMonth}
        open={restOpen}
        onOpenChange={setRestOpen}
      />
      <AddSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        today={today}
        states={states ?? []}
      />
    </div>
  );
}

function SectionTitle({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">{label}</h2>
      {hint && <p className="truncate text-[10px] uppercase tracking-widest text-muted-foreground">{hint}</p>}
    </div>
  );
}

function HabitsByRoutine({
  states,
  routines,
  today,
  heading,
}: {
  states: HabitDayState[];
  routines: Routine[];
  today: LogicalDate;
  heading: string;
}) {
  if (states.length === 0) {
    return (
      <section>
        <SectionTitle label={heading} />
        <p className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-6 text-center text-xs text-muted-foreground">
          Nada pendiente por ahora.{" "}
          <Link to="/habitos" className="text-foreground/80 underline underline-offset-4">
            Ver hábitos
          </Link>
        </p>
      </section>
    );
  }

  const groups: Array<{ key: string; label: string; states: HabitDayState[] }> = [];
  for (const routine of routines) {
    const group = states.filter((state) => state.habit.routineId === routine.id);
    if (group.length > 0) {
      groups.push({
        key: routine.id,
        label: `${routine.emoji} ${routine.name}`,
        states: group,
      });
    }
  }
  const loose = states.filter(
    (state) => !routines.some((routine) => routine.id === state.habit.routineId),
  );
  if (loose.length > 0) groups.push({ key: "sin-rutina", label: "Sin rutina", states: loose });

  return (
    <section>
      <SectionTitle label={heading} />
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.key}>
            <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              {group.label}
            </p>
            <ul className="space-y-2">
              {group.states.map((state) => (
                <HabitDayRow key={state.habit.id} state={state} date={today} today={today} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Tareas de hoy (SPEC §8.3): vencidas arriba, luego la línea de tiempo de las
 * que tienen hora y el resto por prioridad.
 */
function TodayTasks({
  tasks,
  loading,
  today,
  nowTime,
  categories,
}: {
  tasks: Task[];
  loading: boolean;
  today: LogicalDate;
  nowTime: string | null;
  categories: Category[];
}) {
  const [open, setOpen] = useState<Task | null>(null);
  const byId = new Map(categories.map((category) => [category.id, category]));
  const current = open ? (tasks.find((task) => task.id === open.id) ?? open) : null;

  const timed = tasks.filter((task) => task.startTime !== null);
  const untimed = tasks.filter((task) => task.startTime === null);

  return (
    <section>
      <SectionTitle label="Tareas de hoy" hint={loading ? "…" : `${tasks.length}`} />
      {tasks.length === 0 ? (
        <p className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-6 text-center text-xs text-muted-foreground">
          Sin tareas para hoy.{" "}
          <Link to="/tareas" className="text-foreground/80 underline underline-offset-4">
            Ir a Tareas
          </Link>
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {timed.length > 0 && (
            <ol className="flex flex-col gap-2">
              {timed.map((task) => (
                <li key={task.id} className="flex items-start gap-3">
                  <span className="w-12 shrink-0 pt-3 text-[11px] tabular-nums text-muted-foreground">
                    {task.startTime}
                  </span>
                  <ul className="min-w-0 flex-1">
                    <TaskRow
                      task={task}
                      today={today}
                      nowTime={nowTime}
                      category={task.categoryId ? (byId.get(task.categoryId) ?? null) : null}
                      onOpen={() => setOpen(task)}
                    />
                  </ul>
                </li>
              ))}
            </ol>
          )}

          {untimed.length > 0 && (
            <ul className="flex flex-col gap-2">
              {untimed.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  today={today}
                  nowTime={nowTime}
                  category={task.categoryId ? (byId.get(task.categoryId) ?? null) : null}
                  onOpen={() => setOpen(task)}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {current && (
        <TaskDetailSheet
          task={current}
          today={today}
          categories={categories}
          open={current !== null}
          onOpenChange={(value) => !value && setOpen(null)}
        />
      )}
    </section>
  );
}

/** FAB "+": registro de hábito, caída, tarea o movimiento (SPEC §11.1). */
function AddSheet({
  open,
  onOpenChange,
  today,
  states,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: LogicalDate;
  states: HabitDayState[];
}) {
  const [logHabit, setLogHabit] = useState<Habit | null>(null);
  const [fallHabit, setFallHabit] = useState<Habit | null>(null);

  const builds = states.filter((state) => state.habit.polarity === "build");
  const quits = states.filter((state) => state.habit.polarity === "quit");

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title="Añadir"
        description="Registro de hábito, caída, tarea o movimiento."
      >
        <div className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              Registro de hábito
            </p>
            <div className="flex flex-wrap gap-2">
              {builds.map((state) => (
                <button
                  key={state.habit.id}
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    setLogHabit(state.habit);
                  }}
                  className="min-h-11 rounded-lg border border-white/10 px-3 text-xs text-foreground/80"
                >
                  {state.habit.emoji} {state.habit.name}
                </button>
              ))}
              {builds.length === 0 && (
                <p className="text-xs text-muted-foreground">Todavía no hay hábitos buenos.</p>
              )}
            </div>
          </div>

          {quits.length > 0 && (
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                Caída
              </p>
              <div className="flex flex-wrap gap-2">
                {quits.map((state) => (
                  <button
                    key={state.habit.id}
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      setFallHabit(state.habit);
                    }}
                    className="min-h-11 rounded-lg border border-white/10 px-3 text-xs text-foreground/80"
                  >
                    {state.habit.emoji} {state.habit.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Link
              to="/tareas"
              onClick={() => onOpenChange(false)}
              className="min-h-11 rounded-lg border border-white/10 px-4 py-3 text-sm text-foreground"
            >
              Nueva tarea
            </Link>
            <Link
              to="/finanzas"
              onClick={() => onOpenChange(false)}
              className="min-h-11 rounded-lg border border-white/10 px-4 py-3 text-sm text-foreground"
            >
              Nuevo movimiento
            </Link>
          </div>
        </div>
      </Sheet>

      {logHabit && (
        <HabitLogSheet
          habit={logHabit}
          date={today}
          today={today}
          open={logHabit !== null}
          onOpenChange={(value) => !value && setLogHabit(null)}
        />
      )}
      {fallHabit && (
        <FallSheet
          habit={fallHabit}
          today={today}
          open={fallHabit !== null}
          onOpenChange={(value) => !value && setFallHabit(null)}
        />
      )}
    </>
  );
}
