import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { HabitFormSheet } from "@/components/habits/HabitFormSheet";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { HabitSuggestionSheet } from "@/components/tasks/HabitSuggestionSheet";
import { QuickAdd } from "@/components/tasks/QuickAdd";
import { TaskDetailSheet } from "@/components/tasks/TaskDetailSheet";
import { TaskRow } from "@/components/tasks/TaskRow";
import { useCategories, useHabits, useNow, useRoutines, useTasks } from "@/data/hooks";
import { tasksRepo } from "@/data/repos";
import type { Category, Task } from "@/domain/schemas";
import { taskViews } from "@/domain/tasks";
import { formatLongDate, timeOfDay, type LogicalDate } from "@/domain/time";
import { isFlagOn } from "@/lib/search-flags";

export const Route = createFileRoute("/tareas")({
  // Atajo del manifest: /tareas?nueva=1 abre la captura rápida enfocada.
  // El parámetro es opcional, así que los enlaces normales no lo llevan.
  validateSearch: (search: Record<string, unknown>): { nueva?: true } =>
    isFlagOn(search.nueva) ? { nueva: true } : {},
  head: () => ({ meta: [{ title: "Flux — Tareas" }] }),
  component: TasksRoute,
});

type Segment = "today" | "upcoming" | "inbox" | "done";

const SEGMENTS: Array<{ value: Segment; label: string }> = [
  { value: "today", label: "Hoy" },
  { value: "upcoming", label: "Próximas" },
  { value: "inbox", label: "Bandeja" },
  { value: "done", label: "Hechas" },
];

function TasksRoute() {
  const { nueva } = Route.useSearch();
  return (
    <AppShell title="Tareas">
      {(context) => <Tasks {...context} autoFocus={nueva === true} />}
    </AppShell>
  );
}

function Tasks({ time, today, autoFocus }: ShellContext & { autoFocus: boolean }) {
  const tasks = useTasks();
  const categories = useCategories();
  const habits = useHabits();
  const routines = useRoutines();
  const now = useNow(60_000);

  const [segment, setSegment] = useState<Segment>("today");
  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [habitDraft, setHabitDraft] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const nowTime = timeOfDay(now, time.timezone);
  const views = taskViews(tasks ?? [], today, { nowTime });
  const byId = new Map((categories ?? []).map((category) => [category.id, category]));

  // La hoja abierta debe seguir los cambios que ella misma provoca.
  const current = openTask ? ((tasks ?? []).find((task) => task.id === openTask.id) ?? null) : null;

  return (
    <div className="flex flex-col gap-5">
      <QuickAdd
        today={today}
        categories={categories ?? []}
        habits={habits ?? []}
        onSuggestHabit={setSuggested}
        autoFocus={autoFocus}
      />

      <nav className="flex gap-1.5" aria-label="Vistas de tareas">
        {SEGMENTS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={segment === option.value}
            onClick={() => setSegment(option.value)}
            className={`min-h-11 flex-1 rounded-lg border text-xs transition ${
              segment === option.value
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/70"
            }`}
          >
            {option.label}
          </button>
        ))}
      </nav>

      {tasks === undefined ? (
        <p className="text-xs text-muted-foreground">Cargando…</p>
      ) : segment === "today" ? (
        <Group
          tasks={views.today}
          today={today}
          nowTime={nowTime}
          byId={byId}
          onOpen={setOpenTask}
          empty="Nada para hoy. Disfrútalo."
        />
      ) : segment === "upcoming" ? (
        <div className="flex flex-col gap-5">
          {views.upcoming.length === 0 && views.later.length === 0 && (
            <Empty text="Sin tareas en los próximos días." />
          )}
          {views.upcoming.map((day) => (
            <section key={day.date}>
              <h2 className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground first-letter:uppercase">
                {formatLongDate(day.date)}
              </h2>
              <Group
                tasks={day.tasks}
                today={today}
                nowTime={nowTime}
                byId={byId}
                onOpen={setOpenTask}
                empty=""
              />
            </section>
          ))}
          {views.later.length > 0 && (
            <section>
              <h2 className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                Más adelante
              </h2>
              <Group
                tasks={views.later}
                today={today}
                nowTime={nowTime}
                byId={byId}
                onOpen={setOpenTask}
                empty=""
              />
            </section>
          )}
        </div>
      ) : segment === "inbox" ? (
        <Group
          tasks={views.inbox}
          today={today}
          nowTime={nowTime}
          byId={byId}
          onOpen={setOpenTask}
          empty="La bandeja está vacía."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar en lo hecho"
            aria-label="Buscar en lo hecho"
            className="min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.02] px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
          <ul className="flex flex-col gap-2">
            {views.done
              .filter((task) => task.title.toLowerCase().includes(query.trim().toLowerCase()))
              .map((task) => (
                <li
                  key={task.id}
                  className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2"
                >
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground/60 line-through">
                    {task.title}
                  </span>
                  <span className="shrink-0 text-[10px] uppercase tracking-widest text-muted-foreground">
                    {task.status === "discarded" ? "descartada" : "hecha"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void tasksRepo.reopen(task.id)}
                    aria-label={`Reabrir ${task.title}`}
                    className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/50"
                  >
                    <span aria-hidden="true">↺</span>
                  </button>
                </li>
              ))}
          </ul>
          {views.done.length === 0 && <Empty text="Todavía no hay nada hecho." />}
        </div>
      )}

      {current && (
        <TaskDetailSheet
          task={current}
          today={today}
          categories={categories ?? []}
          open={current !== null}
          onOpenChange={(open) => !open && setOpenTask(null)}
        />
      )}

      {suggested && (
        <HabitSuggestionSheet
          title={suggested}
          open={suggested !== null}
          onOpenChange={(open) => !open && setSuggested(null)}
          onConvert={() => {
            setHabitDraft(suggested);
            setSuggested(null);
          }}
        />
      )}

      {habitDraft !== null && (
        <HabitFormSheet
          open={habitDraft !== null}
          onOpenChange={(open) => !open && setHabitDraft(null)}
          today={today}
          routines={routines ?? []}
        />
      )}
    </div>
  );
}

function Group({
  tasks,
  today,
  nowTime,
  byId,
  onOpen,
  empty,
}: {
  tasks: Task[];
  today: LogicalDate;
  nowTime: string | null;
  byId: Map<string, Category>;
  onOpen: (task: Task) => void;
  empty: string;
}) {
  if (tasks.length === 0) return empty ? <Empty text={empty} /> : null;

  return (
    <ul className="flex flex-col gap-2">
      {tasks.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          today={today}
          nowTime={nowTime}
          category={task.categoryId ? (byId.get(task.categoryId) ?? null) : null}
          onOpen={() => onOpen(task)}
        />
      ))}
    </ul>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-6 text-center text-xs text-muted-foreground">
      {text}
    </p>
  );
}
