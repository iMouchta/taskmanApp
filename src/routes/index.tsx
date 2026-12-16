import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { HabitHeatmap } from "@/components/habit-heatmap";
import { useBootstrap } from "@/data/bootstrap";
import {
  useAccountBalances,
  useCategories,
  useDayScore,
  useDayScores,
  useGlobalStreak,
  useHabitDayScores,
  useHabits,
  useHabitsForDay,
  useRewardStates,
  useRoutines,
  useSettings,
  useTasks,
  useTimeSettings,
  useToday,
  useWeekScore,
  type HabitDayState,
} from "@/data/hooks";
import { logsRepo, tasksRepo } from "@/data/repos";
import type { Category, Routine, Task, TaskPriority, TaskStatus } from "@/domain/schemas";
import type { DayScore } from "@/domain/scoring";
import { formatAmount } from "@/domain/money";
import {
  addDays,
  eachDay,
  formatLongDate,
  formatWeekday,
  weekId as weekIdOf,
  type LogicalDate,
  type TimeSettings,
} from "@/domain/time";
import { getCategory, priorityLabel, statusLabel, toneClasses } from "@/lib/task-utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Flux — Tu ritmo diario" },
      {
        name: "description",
        content:
          "Gestiona tareas, hábitos y rutinas con gestos rápidos. Sin fricción, con constancia.",
      },
      { property: "og:title", content: "Flux — Tu ritmo diario" },
      {
        property: "og:description",
        content:
          "Gestiona tareas, hábitos y rutinas con gestos rápidos. Sin fricción, con constancia.",
      },
    ],
  }),
  component: App,
});

type Tab = "today" | "calendar" | "routines" | "search" | "me";

function App() {
  useBootstrap();

  const settings = useSettings();
  const time = useTimeSettings();
  const today = useToday(time);
  const tasks = useTasks();
  const categories = useCategories();

  const [tab, setTab] = useState<Tab>("today");
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showTimer, setShowTimer] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  // Mientras Dexie responde (primer arranque) se muestra el esqueleto, no un
  // spinner bloqueante: la app nunca espera a la red (CLAUDE.md regla 6).
  if (!settings || !time || !today || tasks === undefined || categories === undefined) {
    return <Booting />;
  }

  const openTask = tasks.find((task) => task.id === openTaskId) ?? null;
  const timerTask = tasks.find((task) => task.id === showTimer) ?? null;
  const name = settings.displayName.trim() || "tú";

  const setStatus = (id: string, status: TaskStatus) => {
    if (status === "completed") void tasksRepo.complete(id);
    else if (status === "in_progress") void tasksRepo.start(id);
    else if (status === "discarded") void tasksRepo.discard(id);
    else void tasksRepo.reopen(id);
  };

  return (
    <div className="relative min-h-dvh mesh-bg text-foreground">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <TopBar name={name} today={today} />

        <main className="flex-1 px-5 pb-32 pt-2">
          {tab === "today" && (
            <TodayDeck
              tasks={tasks}
              categories={categories}
              today={today}
              settings={time}
              onUpdateStatus={setStatus}
              onPostpone={(id) => void tasksRepo.postpone(id, today)}
              onOpen={setOpenTaskId}
              onStartTimer={setShowTimer}
            />
          )}
          {tab === "calendar" && (
            <CalendarView
              tasks={tasks}
              categories={categories}
              today={today}
              onOpen={setOpenTaskId}
            />
          )}
          {tab === "routines" && (
            <RoutinesView
              today={today}
              settings={time}
              threshold={settings.globalStreakThreshold}
            />
          )}
          {tab === "search" && (
            <SearchView
              tasks={tasks}
              categories={categories}
              onOpen={setOpenTaskId}
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
            />
          )}
          {tab === "me" && (
            <ProfileView
              name={name}
              tasks={tasks}
              categories={categories}
              today={today}
              settings={time}
              threshold={settings.globalStreakThreshold}
              currency={settings.currency}
            />
          )}
        </main>

        <BottomNav
          tab={tab}
          setTab={setTab}
          initial={name.slice(0, 1).toUpperCase()}
          onCreate={() => setShowCreate(true)}
        />
      </div>

      {openTask && (
        <TaskDetail
          task={openTask}
          categories={categories}
          onClose={() => setOpenTaskId(null)}
          onStatus={(status) => setStatus(openTask.id, status)}
          onTimer={() => {
            setShowTimer(openTask.id);
            setOpenTaskId(null);
          }}
        />
      )}
      {showCreate && (
        <CreateTaskSheet
          categories={categories}
          today={today}
          onClose={() => setShowCreate(false)}
        />
      )}
      {timerTask && (
        <FocusTimer task={timerTask} categories={categories} onClose={() => setShowTimer(null)} />
      )}
    </div>
  );
}

function Booting() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-8 text-center">
      <div>
        <p className="font-display text-2xl tracking-[0.04em] text-foreground">flux</p>
        <p className="mt-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
          preparando tus datos
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Top bar                                                                    */
/* -------------------------------------------------------------------------- */

function TopBar({ name, today }: { name: string; today: LogicalDate }) {
  return (
    <header className="flex items-center justify-between px-5 pb-3 pt-8">
      <div className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-neon-pink to-neon-violet text-base font-semibold text-primary-foreground shadow-[var(--shadow-glow-pink)]">
          {name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="font-arcade text-[11px] uppercase leading-none tracking-[0.25em] text-muted-foreground">
            Hola, {name}
          </p>
          <p className="mt-1 truncate text-sm font-medium text-foreground/90 first-letter:uppercase">
            {formatLongDate(today)}
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label="Notificaciones"
        className="glass relative grid size-11 place-items-center rounded-full text-foreground/80"
      >
        <BellIcon />
      </button>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* TODAY — gesture deck                                                       */
/* -------------------------------------------------------------------------- */

function TodayDeck({
  tasks,
  categories,
  today,
  settings,
  onUpdateStatus,
  onPostpone,
  onOpen,
  onStartTimer,
}: {
  tasks: Task[];
  categories: Category[];
  today: LogicalDate;
  settings: TimeSettings;
  onUpdateStatus: (id: string, status: TaskStatus) => void;
  onPostpone: (id: string) => void;
  onOpen: (id: string) => void;
  onStartTimer: (id: string) => void;
}) {
  const score = useDayScore(today, settings);
  const habitsToday = useHabitsForDay(today, settings);

  const todayTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.scheduledDate === today && task.status !== "discarded")
        .sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99")),
    [tasks, today],
  );

  const pending = todayTasks.filter((task) => task.status !== "completed");
  const done = todayTasks.filter((task) => task.status === "completed").length;
  const total = todayTasks.length;
  const percent = score?.percent === null || score === undefined ? null : Math.round(score.percent);

  const [index, setIndex] = useState(0);
  const current = pending[index];
  const next = pending[index + 1];
  const after = pending[index + 2];

  const handleAction = (action: "complete" | "skip" | "start" | "postpone") => {
    if (!current) return;
    if (action === "complete") onUpdateStatus(current.id, "completed");
    if (action === "start") onUpdateStatus(current.id, "in_progress");
    if (action === "postpone") onPostpone(current.id);
    setIndex((value) => Math.min(value + 1, pending.length));
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="glass rounded-3xl p-5 animate-float-in scanlines">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-cyan">
              Tu ritmo de hoy
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold leading-[1.05] tracking-tight">
              {pending.length > 0 ? `${pending.length} por hacer` : "Día completado ✨"}
            </h1>
          </div>
          <div className="text-right">
            <p className="font-arcade text-2xl leading-none text-neon-lime">
              {percent === null ? "—" : `${percent}%`}
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              {done}/{total} tareas
            </p>
          </div>
        </div>
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-neon-pink via-neon-violet to-neon-cyan transition-[width] duration-700"
            style={{ width: `${percent ?? 0}%` }}
          />
        </div>
      </section>

      {habitsToday && habitsToday.length > 0 && <TodayHabits states={habitsToday} today={today} />}

      <section className="relative h-[440px]">
        {after && (
          <div className="absolute inset-x-6 top-4 h-[400px] glass rounded-3xl opacity-50 scale-[0.94]" />
        )}
        {next && (
          <div className="absolute inset-x-3 top-2 h-[420px] glass rounded-3xl opacity-80 scale-[0.97]" />
        )}
        {current ? (
          <SwipeCard
            key={current.id}
            task={current}
            categories={categories}
            onAction={handleAction}
            onOpen={() => onOpen(current.id)}
            onTimer={() => onStartTimer(current.id)}
          />
        ) : (
          <EmptyDeck />
        )}
      </section>

      {current && (
        <section className="flex items-center justify-between px-2">
          <ActionButton
            label="Posponer"
            tone="amber"
            onClick={() => handleAction("postpone")}
            icon={<ClockIcon />}
          />
          <button
            onClick={() => handleAction("complete")}
            className="grid size-20 place-items-center rounded-full bg-gradient-to-br from-neon-lime to-neon-cyan text-primary-foreground shadow-[var(--shadow-glow-cyan)] transition active:scale-95"
            aria-label="Completar"
          >
            <CheckIcon className="size-9" />
          </button>
          <ActionButton
            label="Saltar"
            tone="pink"
            onClick={() => handleAction("skip")}
            icon={<SkipIcon />}
          />
        </section>
      )}

      <p className="text-center font-arcade text-xs uppercase tracking-[0.3em] text-muted-foreground">
        Desliza · toca · respira
      </p>
    </div>
  );
}

/** Hábitos del día con su check: la acción más frecuente de Hoy (SPEC §11.1). */
function TodayHabits({ states, today }: { states: HabitDayState[]; today: LogicalDate }) {
  const pending = states.filter((state) => state.habit.polarity === "build" && state.due);
  if (pending.length === 0) return null;

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Hábitos de hoy</p>
      <ul className="mt-3 space-y-2">
        {pending.map((state) => {
          const done = state.credit >= 1;
          return (
            <li key={state.habit.id} className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void logsRepo.toggle(state.habit, today, today)}
                aria-label={`${done ? "Desmarcar" : "Marcar"} ${state.habit.name}`}
                className={`grid size-11 shrink-0 place-items-center rounded-md border transition ${
                  done
                    ? "border-accent bg-accent/80 text-accent-foreground"
                    : "border-white/15 text-transparent"
                }`}
              >
                ✓
              </button>
              <span className="min-w-0 flex-1 text-sm text-foreground/90">
                <span className="mr-2 text-foreground/60">{state.habit.emoji}</span>
                {state.habit.name}
              </span>
              {state.perWeek && (
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  {state.perWeek.done}/{state.perWeek.target}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SwipeCard({
  task,
  categories,
  onAction,
  onOpen,
  onTimer,
}: {
  task: Task;
  categories: Category[];
  onAction: (action: "complete" | "skip" | "start" | "postpone") => void;
  onOpen: () => void;
  onTimer: () => void;
}) {
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [exiting, setExiting] = useState<null | "left" | "right" | "up" | "down">(null);
  const category = getCategory(task.categoryId, categories);
  const tones = toneClasses(category.tone);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (exiting) return;
    setOrigin({ x: event.clientX, y: event.clientY });
    setDragging(true);
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!origin) return;
    setDrag({ x: event.clientX - origin.x, y: event.clientY - origin.y });
  };
  const finish = () => {
    if (!origin) return;
    const { x, y } = drag;
    const absX = Math.abs(x);
    const absY = Math.abs(y);
    if (absX > 110 && absX >= absY) {
      const dir = x > 0 ? "right" : "left";
      setExiting(dir);
      setTimeout(() => onAction(dir === "right" ? "complete" : "skip"), 280);
    } else if (absY > 110) {
      const dir = y < 0 ? "up" : "down";
      setExiting(dir);
      setTimeout(() => onAction(dir === "up" ? "start" : "postpone"), 280);
    } else {
      setDrag({ x: 0, y: 0 });
    }
    setOrigin(null);
    setDragging(false);
  };

  const rotate = drag.x / 18;
  const completeHint = drag.x > 40;
  const skipHint = drag.x < -40;
  const startHint = drag.y < -40 && Math.abs(drag.y) > Math.abs(drag.x);
  const postponeHint = drag.y > 40 && Math.abs(drag.y) > Math.abs(drag.x);

  return (
    <div
      data-swipe={exiting ?? undefined}
      style={
        exiting
          ? undefined
          : {
              transform: `translate(${drag.x}px, ${drag.y}px) rotate(${rotate}deg)`,
              transition: dragging ? "none" : "transform 220ms cubic-bezier(0.16,1,0.3,1)",
            }
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      className="glass-strong relative h-[440px] touch-none select-none rounded-3xl p-6 shadow-[var(--shadow-glass)] scanlines animate-pop-in"
    >
      <HintBadge show={completeHint} pos="left" tone="lime" label="Completar" />
      <HintBadge show={skipHint} pos="right" tone="pink" label="Saltar" />
      <HintBadge show={startHint} pos="bottom" tone="cyan" label="Empezar" />
      <HintBadge show={postponeHint} pos="top" tone="amber" label="Posponer" />

      <div className="flex items-start justify-between">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones.bg} ${tones.text}`}
        >
          <span>{category.emoji}</span> {category.name}
        </span>
        <span className="font-arcade text-sm uppercase tracking-widest text-foreground/60">
          {task.startTime ?? "sin hora"}
        </span>
      </div>

      <h2 className="mt-6 font-display text-[2rem] font-bold leading-[1.05] tracking-tight text-balance">
        {task.title}
      </h2>
      {task.description && (
        <p className="mt-3 text-sm leading-relaxed text-foreground/70 text-pretty">
          {task.description}
        </p>
      )}

      <div className="absolute inset-x-6 bottom-6 space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Pill label="Duración" value={task.estimateMin ? `${task.estimateMin}m` : "—"} />
          <Pill label="Prioridad" value={priorityLabel(task.priority)} />
          <Pill label="Estado" value={statusLabel(task.status)} />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onTimer}
            className="glass-soft flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-medium text-foreground/90 active:scale-[0.98]"
          >
            <PlayIcon className="size-4" /> Empezar
          </button>
          <button
            onClick={onOpen}
            className="glass-soft grid h-11 w-11 place-items-center rounded-2xl text-foreground/80 active:scale-[0.98]"
            aria-label="Detalles"
          >
            <ArrowIcon className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function HintBadge({
  show,
  pos,
  tone,
  label,
}: {
  show: boolean;
  pos: "left" | "right" | "top" | "bottom";
  tone: "lime" | "pink" | "cyan" | "amber";
  label: string;
}) {
  const t = toneClasses(tone);
  const posClass =
    pos === "left"
      ? "top-6 left-6"
      : pos === "right"
        ? "top-6 right-6"
        : pos === "top"
          ? "top-6 left-1/2 -translate-x-1/2"
          : "bottom-24 left-1/2 -translate-x-1/2";
  return (
    <span
      className={`pointer-events-none absolute z-10 rounded-full border px-3 py-1 font-arcade text-[11px] uppercase tracking-[0.25em] transition ${posClass} ${t.bg} ${t.text} border-current/30`}
      style={{ opacity: show ? 1 : 0, transform: `scale(${show ? 1 : 0.85})` }}
    >
      {label}
    </span>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-soft rounded-xl px-2 py-2">
      <p className="font-arcade text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p className="mt-0.5 truncate text-xs font-semibold text-foreground/90">{value}</p>
    </div>
  );
}

function ActionButton({
  label,
  tone,
  icon,
  onClick,
}: {
  label: string;
  tone: "amber" | "pink" | "cyan";
  icon: React.ReactNode;
  onClick: () => void;
}) {
  const t = toneClasses(tone);
  return (
    <button
      onClick={onClick}
      className={`glass flex flex-col items-center gap-1.5 rounded-2xl px-4 py-2.5 active:scale-95 ${t.text}`}
    >
      <span className="grid size-9 place-items-center rounded-full bg-current/10">{icon}</span>
      <span className="font-arcade text-[10px] uppercase tracking-widest">{label}</span>
    </button>
  );
}

function EmptyDeck() {
  return (
    <div className="glass-strong grid h-[440px] place-items-center rounded-3xl p-8 text-center">
      <div>
        <p className="font-arcade text-2xl text-neon-lime">★ ★ ★</p>
        <h3 className="mt-4 font-display text-2xl font-bold">Día limpio</h3>
        <p className="mt-2 text-sm text-foreground/70">
          Has revisado todo lo de hoy. Disfruta el momento o añade algo nuevo.
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* CALENDAR                                                                   */
/* -------------------------------------------------------------------------- */

function CalendarView({
  tasks,
  categories,
  today,
  onOpen,
}: {
  tasks: Task[];
  categories: Category[];
  today: LogicalDate;
  onOpen: (id: string) => void;
}) {
  const [selected, setSelected] = useState<LogicalDate>(today);
  const days = useMemo(() => eachDay(addDays(today, -3), addDays(today, 10)), [today]);

  const dayTasks = tasks
    .filter((task) => task.scheduledDate === selected && task.status !== "discarded")
    .sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"));

  return (
    <div className="flex flex-col gap-5">
      <header className="animate-float-in">
        <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-cyan">Agenda</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight first-letter:uppercase">
          {formatLongDate(selected)}
        </h1>
      </header>

      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <div className="flex gap-2.5">
          {days.map((date) => {
            const has = tasks.some((task) => task.scheduledDate === date);
            const active = date === selected;
            const isToday = date === today;
            return (
              <button
                key={date}
                onClick={() => setSelected(date)}
                className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-2xl px-2 py-3 transition ${
                  active
                    ? "bg-gradient-to-b from-neon-pink to-neon-violet text-primary-foreground shadow-[var(--shadow-glow-pink)]"
                    : "glass text-foreground/80"
                }`}
              >
                <span className="font-arcade text-[10px] uppercase tracking-widest opacity-80">
                  {formatWeekday(date).slice(0, 3)}
                </span>
                <span className="text-xl font-semibold">{Number(date.slice(8, 10))}</span>
                <span
                  className={`size-1.5 rounded-full ${
                    has ? (active ? "bg-primary-foreground" : "bg-neon-cyan") : "bg-transparent"
                  } ${isToday && !active ? "ring-2 ring-neon-lime" : ""}`}
                />
              </button>
            );
          })}
        </div>
      </div>

      <section className="space-y-3">
        {dayTasks.length === 0 ? (
          <div className="glass rounded-2xl p-6 text-center text-sm text-foreground/70">
            No hay nada programado este día. Disfrútalo o crea algo.
          </div>
        ) : (
          dayTasks.map((task) => (
            <TimelineRow
              key={task.id}
              task={task}
              categories={categories}
              onOpen={() => onOpen(task.id)}
            />
          ))
        )}
      </section>
    </div>
  );
}

function TimelineRow({
  task,
  categories,
  onOpen,
}: {
  task: Task;
  categories: Category[];
  onOpen: () => void;
}) {
  const category = getCategory(task.categoryId, categories);
  const tones = toneClasses(category.tone);
  const completed = task.status === "completed";
  return (
    <button
      onClick={onOpen}
      className="glass flex w-full items-stretch gap-3 rounded-2xl p-3 text-left active:scale-[0.99]"
    >
      <div className="flex w-12 shrink-0 flex-col items-center justify-center">
        <span className="font-arcade text-sm text-foreground/80">{task.startTime ?? "—"}</span>
        <span className="mt-1 font-arcade text-[10px] text-muted-foreground">
          {task.estimateMin ? `${task.estimateMin}m` : ""}
        </span>
      </div>
      <div className={`w-px shrink-0 ${tones.bg}`} />
      <div className="min-w-0 flex-1 py-1">
        <div className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${tones.dot}`} />
          <span className="font-arcade text-[10px] uppercase tracking-widest text-foreground/60">
            {category.name}
          </span>
        </div>
        <p
          className={`mt-1 truncate text-sm font-semibold ${
            completed ? "text-foreground/40 line-through" : "text-foreground/95"
          }`}
        >
          {task.title}
        </p>
      </div>
      <div className="grid w-10 shrink-0 place-items-center">
        <StatusGlyph status={task.status} />
      </div>
    </button>
  );
}

function StatusGlyph({ status }: { status: TaskStatus }) {
  if (status === "completed")
    return (
      <span className="grid size-7 place-items-center rounded-full bg-neon-lime/20 text-neon-lime">
        <CheckIcon className="size-4" />
      </span>
    );
  if (status === "in_progress")
    return (
      <span className="grid size-7 place-items-center rounded-full bg-neon-cyan/20 text-neon-cyan">
        <span className="size-2 rounded-full bg-current animate-pulse-soft" />
      </span>
    );
  if (status === "discarded")
    return (
      <span className="grid size-7 place-items-center rounded-full border border-white/15 text-foreground/40">
        <SkipIcon className="size-3.5" />
      </span>
    );
  return <span className="size-7 rounded-full border border-white/15" />;
}

/* -------------------------------------------------------------------------- */
/* ROUTINES — hábitos, heatmap y rutinas por franja                           */
/* -------------------------------------------------------------------------- */

const HISTORY_DAYS = 119;

function RoutinesView({
  today,
  settings,
  threshold,
}: {
  today: LogicalDate;
  settings: TimeSettings;
  threshold: number;
}) {
  const [habitId, setHabitId] = useState<string | null>(null);

  const habits = useHabits();
  const routines = useRoutines();
  const statesToday = useHabitsForDay(today, settings);
  const from = addDays(today, -HISTORY_DAYS);
  const allScores = useDayScores(from, today, settings);
  const habitScores = useHabitDayScores(habitId, from, today, settings);
  const streak = useGlobalStreak(today, settings, threshold, HISTORY_DAYS + 1);
  const week = useWeekScore(weekIdOf(today), settings);

  const heatmapDays: DayScore[] = (habitId ? habitScores : allScores) ?? [];

  const selectedHabit = habits?.find((habit) => habit.id === habitId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <header className="animate-float-in">
        <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Rutinas</p>
        <h1 className="mt-2 font-display text-2xl tracking-[0.04em]">tus hábitos</h1>
        <p className="mt-1 text-xs text-foreground/60">la constancia se mide en cuadros.</p>
      </header>

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Racha actual
          </p>
          <p className="mt-2 font-display text-3xl tracking-[0.04em] text-accent">
            {String(streak?.current ?? 0).padStart(2, "0")}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">días</p>
        </div>
        <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Mejor racha</p>
          <p className="mt-2 font-display text-3xl tracking-[0.04em] text-foreground">
            {String(streak?.best ?? 0).padStart(2, "0")}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">días</p>
        </div>
      </section>

      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <div className="flex gap-2">
          <button
            onClick={() => setHabitId(null)}
            className={`shrink-0 rounded-md border px-3 py-1.5 text-[11px] uppercase tracking-widest transition ${
              habitId === null
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/70"
            }`}
          >
            Todos
          </button>
          {(habits ?? []).map((habit) => {
            const active = habitId === habit.id;
            return (
              <button
                key={habit.id}
                onClick={() => setHabitId(active ? null : habit.id)}
                className={`shrink-0 rounded-md border px-3 py-1.5 text-[11px] uppercase tracking-widest transition ${
                  active
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                <span className="mr-1">{habit.emoji}</span>
                {habit.name}
              </button>
            );
          })}
        </div>
      </div>

      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Últimas 17 semanas
          </p>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {week?.percent === null || week === undefined
              ? "semana sin datos"
              : `semana ${Math.round(week.percent)} %`}
          </p>
        </div>
        <HabitHeatmap
          days={heatmapDays}
          label={selectedHabit ? selectedHabit.name : "todos los hábitos"}
        />
      </section>

      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Hoy</p>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{today}</p>
        </div>
        <ul className="space-y-2">
          {(statesToday ?? []).map((state) => (
            <HabitRow key={state.habit.id} state={state} today={today} />
          ))}
        </ul>
      </section>

      <section>
        <p className="mb-3 text-[10px] uppercase tracking-widest text-muted-foreground">
          Rituales por franja
        </p>
        <div className="space-y-3">
          {(routines ?? []).map((routine) => (
            <RoutineCard
              key={routine.id}
              routine={routine}
              states={(statesToday ?? []).filter((state) => state.habit.routineId === routine.id)}
              today={today}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

const BLOCK_LABEL: Record<Routine["block"], string> = {
  morning: "Mañana",
  afternoon: "Tarde",
  night: "Noche",
};

function HabitRow({ state, today }: { state: HabitDayState; today: LogicalDate }) {
  const { habit } = state;
  const isQuit = habit.polarity === "quit";
  const done = state.credit >= 1;

  return (
    <li className="flex items-center gap-3 rounded-md border border-white/5 bg-white/[0.02] px-3 py-2">
      {isQuit ? (
        <span
          className={`grid size-5 place-items-center rounded-[3px] border text-[10px] ${
            state.uncovered > 0
              ? "border-destructive/60 bg-destructive/15 text-destructive"
              : "border-white/15 text-foreground/50"
          }`}
        >
          {state.value > 0 ? state.value : "·"}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => void logsRepo.toggle(habit, today, today)}
          aria-label={`${done ? "Desmarcar" : "Marcar"} ${habit.name}`}
          className={`grid size-5 place-items-center rounded-[3px] border ${
            done
              ? "border-accent bg-accent/80 text-accent-foreground"
              : "border-white/15 text-transparent"
          }`}
        >
          ✓
        </button>
      )}
      <span className="min-w-0 flex-1 text-sm text-foreground/90">
        <span className="mr-2 text-foreground/60">{habit.emoji}</span>
        {habit.name}
      </span>
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
        {isQuit
          ? state.value > 0
            ? `${state.value} hoy`
            : "limpio"
          : state.perWeek
            ? `${state.perWeek.done}/${state.perWeek.target}`
            : state.due
              ? "hoy"
              : "libre"}
      </span>
    </li>
  );
}

function RoutineCard({
  routine,
  states,
  today,
}: {
  routine: Routine;
  states: HabitDayState[];
  today: LogicalDate;
}) {
  const total = states.length;
  const done = states.filter((state) => state.credit >= 1).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <article className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {BLOCK_LABEL[routine.block]}
          </p>
          <h3 className="mt-1 text-sm font-semibold text-foreground/95">
            <span className="mr-2 text-foreground/60">{routine.emoji}</span>
            {routine.name}
          </h3>
        </div>
        <span className="text-xs tabular-nums text-foreground/80">{percent}%</span>
      </header>
      <div className="mt-3 h-[3px] w-full overflow-hidden rounded-full bg-white/8">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      {total === 0 ? (
        <p className="mt-3 text-xs text-foreground/55">Sin hábitos en esta franja todavía.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {states.map((state) => {
            const checked = state.credit >= 1;
            return (
              <li key={state.habit.id} className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void logsRepo.toggle(state.habit, today, today)}
                  aria-label={`${checked ? "Desmarcar" : "Marcar"} ${state.habit.name}`}
                  className={`grid size-4 place-items-center rounded-[3px] border ${
                    checked
                      ? "border-accent bg-accent/80 text-accent-foreground"
                      : "border-white/15 text-transparent"
                  }`}
                >
                  ✓
                </button>
                <span
                  className={checked ? "text-foreground/50 line-through" : "text-foreground/85"}
                >
                  {state.habit.name}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* SEARCH + Categories filter                                                 */
/* -------------------------------------------------------------------------- */

function SearchView({
  tasks,
  categories,
  onOpen,
  categoryFilter,
  setCategoryFilter,
}: {
  tasks: Task[];
  categories: Category[];
  onOpen: (id: string) => void;
  categoryFilter: string | null;
  setCategoryFilter: (id: string | null) => void;
}) {
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (categoryFilter && task.categoryId !== categoryFilter) return false;
      if (!term) return true;
      return (
        task.title.toLowerCase().includes(term) ||
        (task.description ?? "").toLowerCase().includes(term) ||
        statusLabel(task.status).toLowerCase().includes(term) ||
        getCategory(task.categoryId, categories).name.toLowerCase().includes(term)
      );
    });
  }, [query, tasks, categories, categoryFilter]);

  return (
    <div className="flex flex-col gap-5">
      <header className="animate-float-in">
        <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-cyan">Buscar</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
          Encuentra cualquier cosa
        </h1>
      </header>

      <label className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
        <SearchIcon className="size-4 text-foreground/60" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Título, descripción, categoría, estado…"
          className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </label>

      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <div className="flex gap-2">
          <FilterChip
            active={categoryFilter === null}
            onClick={() => setCategoryFilter(null)}
            label="Todas"
          />
          {categories.map((category) => {
            const tones = toneClasses(category.tone);
            const active = categoryFilter === category.id;
            return (
              <button
                key={category.id}
                onClick={() => setCategoryFilter(active ? null : category.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? `${tones.bg} ${tones.text} ring-1 ${tones.ring}`
                    : "glass text-foreground/70"
                }`}
              >
                <span>{category.emoji}</span>
                {category.name}
              </button>
            );
          })}
        </div>
      </div>

      <p className="font-arcade text-[10px] uppercase tracking-widest text-muted-foreground">
        {results.length} resultado{results.length === 1 ? "" : "s"}
      </p>

      <div className="space-y-3">
        {results.length === 0 ? (
          <div className="glass rounded-2xl p-6 text-center text-sm text-foreground/70">
            Sin coincidencias. Prueba con otra palabra.
          </div>
        ) : (
          results.map((task) => (
            <ResultRow
              key={task.id}
              task={task}
              categories={categories}
              onOpen={() => onOpen(task.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
        active
          ? "bg-gradient-to-r from-neon-pink to-neon-violet text-primary-foreground"
          : "glass text-foreground/70"
      }`}
    >
      {label}
    </button>
  );
}

function ResultRow({
  task,
  categories,
  onOpen,
}: {
  task: Task;
  categories: Category[];
  onOpen: () => void;
}) {
  const category = getCategory(task.categoryId, categories);
  const tones = toneClasses(category.tone);
  return (
    <button
      onClick={onOpen}
      className="glass flex w-full items-center gap-3 rounded-2xl p-3 text-left active:scale-[0.99]"
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-xl ${tones.bg} ${tones.text}`}
      >
        {category.emoji}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{task.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {category.name}
          {task.scheduledDate ? ` · ${formatLongDate(task.scheduledDate)}` : " · sin fecha"}
          {task.startTime ? ` · ${task.startTime}` : ""}
        </p>
      </div>
      <StatusGlyph status={task.status} />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* PROFILE                                                                    */
/* -------------------------------------------------------------------------- */

function ProfileView({
  name,
  tasks,
  categories,
  today,
  settings,
  threshold,
  currency,
}: {
  name: string;
  tasks: Task[];
  categories: Category[];
  today: LogicalDate;
  settings: TimeSettings;
  threshold: number;
  currency: string | null;
}) {
  const streak = useGlobalStreak(today, settings, threshold);
  const week = useWeekScore(weekIdOf(today), settings);
  const rewards = useRewardStates();
  const accounts = useAccountBalances();
  const completed = tasks.filter((task) => task.status === "completed").length;
  const totalBalance = (accounts ?? []).reduce((sum, entry) => sum + entry.balance, 0);

  return (
    <div className="flex flex-col gap-5">
      <header className="animate-float-in flex items-center gap-4">
        <div className="grid size-16 place-items-center rounded-3xl bg-gradient-to-br from-neon-pink to-neon-violet text-2xl font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)]">
          {name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold leading-tight">{name}</h1>
          <p className="text-sm text-foreground/70">Constancia que se nota</p>
        </div>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <StatCard label="Racha" value={`${streak?.current ?? 0}d`} tone="pink" />
        <StatCard
          label="Esta semana"
          value={
            week?.percent === null || week === undefined ? "—" : `${Math.round(week.percent)}%`
          }
          tone="cyan"
        />
        <StatCard label="Completadas" value={String(completed)} tone="lime" />
      </section>

      {rewards && rewards.length > 0 && (
        <section className="glass rounded-3xl p-5">
          <h3 className="font-arcade text-[10px] uppercase tracking-widest text-neon-cyan">
            Reserva
          </h3>
          <ul className="mt-3 divide-y divide-white/5">
            {rewards.map((state) => (
              <li key={state.reward.id} className="flex items-center justify-between py-3">
                <span className="text-sm text-foreground/85">
                  <span className="mr-2 text-foreground/60">{state.reward.emoji}</span>
                  {state.reward.name}
                </span>
                <span className="text-sm tabular-nums text-foreground/70">
                  {state.balance} {state.reward.unitLabel}
                  {state.balance === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {accounts && accounts.length > 0 && (
        <section className="glass rounded-3xl p-5">
          <h3 className="font-arcade text-[10px] uppercase tracking-widest text-neon-lime">
            Finanzas
          </h3>
          <ul className="mt-3 divide-y divide-white/5">
            {accounts.map((entry) => (
              <li key={entry.account.id} className="flex items-center justify-between py-3">
                <span className="text-sm text-foreground/85">
                  <span className="mr-2 text-foreground/60">{entry.account.emoji}</span>
                  {entry.account.name}
                </span>
                <span className="text-sm tabular-nums text-foreground/70">
                  {formatAmount(entry.balance, currency)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-right text-xs uppercase tracking-widest text-muted-foreground">
            total {formatAmount(totalBalance, currency)}
          </p>
        </section>
      )}

      <section className="glass rounded-3xl p-5">
        <h3 className="font-arcade text-[10px] uppercase tracking-widest text-neon-lime">
          Categorías
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {categories.map((category) => {
            const tones = toneClasses(category.tone);
            return (
              <span
                key={category.id}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${tones.bg} ${tones.text}`}
              >
                <span>{category.emoji}</span> {category.name}
              </span>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "pink" | "cyan" | "lime";
}) {
  const tones = toneClasses(tone);
  return (
    <div className="glass rounded-2xl p-4">
      <p className={`font-arcade text-[10px] uppercase tracking-widest ${tones.text}`}>{label}</p>
      <p className="mt-1 font-display text-xl font-bold">{value}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* BOTTOM NAV                                                                 */
/* -------------------------------------------------------------------------- */

function BottomNav({
  tab,
  setTab,
  initial,
  onCreate,
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  initial: string;
  onCreate: () => void;
}) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md px-5 pb-5">
      <div className="glass-strong relative flex items-center justify-between rounded-3xl px-4 py-3 shadow-[var(--shadow-glass)]">
        <NavBtn
          label="Hoy"
          active={tab === "today"}
          onClick={() => setTab("today")}
          icon={<SparkIcon />}
        />
        <NavBtn
          label="Agenda"
          active={tab === "calendar"}
          onClick={() => setTab("calendar")}
          icon={<CalendarIcon />}
        />
        <button
          onClick={onCreate}
          aria-label="Nueva tarea"
          className="-mt-8 grid size-14 place-items-center rounded-full bg-gradient-to-br from-neon-pink via-neon-violet to-neon-cyan text-primary-foreground shadow-[var(--shadow-glow-pink)] active:scale-95"
        >
          <PlusIcon className="size-6" />
        </button>
        <NavBtn
          label="Rutinas"
          active={tab === "routines"}
          onClick={() => setTab("routines")}
          icon={<LoopIcon />}
        />
        <NavBtn
          label="Buscar"
          active={tab === "search"}
          onClick={() => setTab("search")}
          icon={<SearchIcon />}
        />
      </div>
      <button
        onClick={() => setTab("me")}
        aria-label="Mi perfil"
        className={`absolute -top-2 right-7 grid size-9 place-items-center rounded-full glass text-xs font-bold ${
          tab === "me" ? "ring-2 ring-neon-pink" : ""
        }`}
      >
        {initial}
      </button>
    </nav>
  );
}

function NavBtn({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-1 transition ${
        active ? "text-neon-cyan" : "text-foreground/55"
      }`}
    >
      <span className="grid size-6 place-items-center">{icon}</span>
      <span className="font-arcade text-[10px] uppercase tracking-widest">{label}</span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* DETAIL SHEET                                                               */
/* -------------------------------------------------------------------------- */

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="mx-auto w-full max-w-md animate-pop-in"
      >
        {children}
      </div>
    </div>
  );
}

const DETAIL_STATUSES: TaskStatus[] = ["pending", "in_progress", "completed"];

function TaskDetail({
  task,
  categories,
  onClose,
  onStatus,
  onTimer,
}: {
  task: Task;
  categories: Category[];
  onClose: () => void;
  onStatus: (status: TaskStatus) => void;
  onTimer: () => void;
}) {
  const category = getCategory(task.categoryId, categories);
  const tones = toneClasses(category.tone);

  return (
    <Sheet onClose={onClose}>
      <div className="glass-strong max-h-[88dvh] overflow-y-auto rounded-t-[2rem] p-6 shadow-[var(--shadow-glass)]">
        <div className="mx-auto mb-4 h-1 w-12 rounded-full bg-white/20" />

        <div className="flex items-start justify-between">
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones.bg} ${tones.text}`}
          >
            {category.emoji} {category.name}
          </span>
          <span className="font-arcade text-sm uppercase tracking-widest text-foreground/60">
            {task.startTime ?? "sin hora"}
            {task.estimateMin ? ` · ${task.estimateMin}m` : ""}
          </span>
        </div>

        <h2 className="mt-5 font-display text-3xl font-bold leading-tight text-balance">
          {task.title}
        </h2>
        {task.description && (
          <p className="mt-3 text-sm leading-relaxed text-foreground/75">{task.description}</p>
        )}

        {task.dueDate && (
          <p className="mt-3 text-xs uppercase tracking-widest text-muted-foreground">
            plazo · {formatLongDate(task.dueDate)}
            {task.dueTime ? ` ${task.dueTime}` : ""}
          </p>
        )}

        <div className="mt-5 grid grid-cols-3 gap-2">
          {DETAIL_STATUSES.map((status) => {
            const active = task.status === status;
            return (
              <button
                key={status}
                onClick={() => onStatus(status)}
                className={`rounded-2xl px-2 py-3 text-xs font-semibold transition ${
                  active
                    ? "bg-gradient-to-br from-neon-pink to-neon-violet text-primary-foreground"
                    : "glass-soft text-foreground/80"
                }`}
              >
                {statusLabel(status)}
              </button>
            );
          })}
        </div>

        {task.subtasks.length > 0 && (
          <div className="mt-5">
            <p className="font-arcade text-[10px] uppercase tracking-widest text-neon-cyan">
              Subtareas
            </p>
            <ul className="mt-2 space-y-2">
              {[...task.subtasks]
                .sort((a, b) => a.order - b.order)
                .map((subtask) => (
                  <li key={subtask.id} className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void tasksRepo.toggleSubtask(task.id, subtask.id)}
                      aria-label={`${subtask.done ? "Desmarcar" : "Marcar"} ${subtask.title}`}
                      className={`grid size-11 shrink-0 place-items-center rounded-xl border ${
                        subtask.done
                          ? "border-accent bg-accent/80 text-accent-foreground"
                          : "border-white/15 text-transparent"
                      }`}
                    >
                      ✓
                    </button>
                    <span
                      className={`text-sm ${
                        subtask.done ? "text-foreground/45 line-through" : "text-foreground/85"
                      }`}
                    >
                      {subtask.title}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex gap-2">
          <button
            onClick={() => {
              void tasksRepo.discard(task.id);
              onClose();
            }}
            className="glass-soft flex-1 rounded-2xl py-3.5 text-sm font-semibold text-foreground/80"
          >
            Descartar
          </button>
          <button
            onClick={onTimer}
            className="flex flex-[1.4] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-neon-lime to-neon-cyan py-3.5 text-sm font-bold text-primary-foreground shadow-[var(--shadow-glow-cyan)]"
          >
            <PlayIcon className="size-4" /> Empezar enfoque
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* CREATE TASK                                                                */
/* -------------------------------------------------------------------------- */

function CreateTaskSheet({
  categories,
  today,
  onClose,
}: {
  categories: Category[];
  today: LogicalDate;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(categories[0]?.id ?? null);
  const [priority, setPriority] = useState<TaskPriority>("medium");

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    void tasksRepo.add({
      title: trimmed,
      description: description.trim() || null,
      priority,
      categoryId,
      scheduledDate: today,
    });
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <div className="glass-strong max-h-[92dvh] overflow-y-auto rounded-t-[2rem] p-6">
        <div className="mx-auto mb-4 h-1 w-12 rounded-full bg-white/20" />
        <p className="font-arcade text-[10px] uppercase tracking-[0.3em] text-neon-cyan">
          Nueva tarea
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold">¿Qué quieres lograr?</h2>

        <div className="mt-5 space-y-4">
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Título"
            className="w-full rounded-2xl glass-soft px-4 py-3 text-lg font-semibold placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-neon-pink/50"
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Descripción (opcional)"
            rows={3}
            className="w-full resize-none rounded-2xl glass-soft px-4 py-3 text-sm placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-neon-cyan/40"
          />

          <div>
            <p className="font-arcade mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              Categoría
            </p>
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => {
                const tones = toneClasses(category.tone);
                const active = categoryId === category.id;
                return (
                  <button
                    key={category.id}
                    onClick={() => setCategoryId(category.id)}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${tones.bg} ${tones.text} ring-1 ${tones.ring}`
                        : "glass-soft text-foreground/75"
                    }`}
                  >
                    <span>{category.emoji}</span> {category.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="font-arcade mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              Prioridad
            </p>
            <div className="flex gap-1.5">
              {(["low", "medium", "high"] as TaskPriority[]).map((value) => (
                <button
                  key={value}
                  onClick={() => setPriority(value)}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
                    priority === value
                      ? "bg-gradient-to-br from-neon-amber to-neon-pink text-primary-foreground"
                      : "glass-soft text-foreground/70"
                  }`}
                >
                  {priorityLabel(value)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            onClick={onClose}
            className="glass-soft flex-1 rounded-2xl py-3.5 text-sm font-semibold"
          >
            Cancelar
          </button>
          <button
            onClick={submit}
            disabled={!title.trim()}
            className="flex-[1.4] rounded-2xl bg-gradient-to-r from-neon-pink to-neon-violet py-3.5 text-sm font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)] disabled:opacity-50"
          >
            Crear tarea
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* FOCUS TIMER                                                                */
/* -------------------------------------------------------------------------- */

const DEFAULT_FOCUS_MIN = 25;

/** Intervalo de 1 s para el temporizador, pausable. */
function useTicker(running: boolean, onTick: () => void) {
  const callback = useRef(onTick);

  useEffect(() => {
    callback.current = onTick;
  }, [onTick]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => callback.current(), 1000);
    return () => clearInterval(timer);
  }, [running]);
}

function FocusTimer({
  task,
  categories,
  onClose,
}: {
  task: Task;
  categories: Category[];
  onClose: () => void;
}) {
  const category = getCategory(task.categoryId, categories);
  const tones = toneClasses(category.tone);
  const total = (task.estimateMin ?? DEFAULT_FOCUS_MIN) * 60;
  const [remaining, setRemaining] = useState(total);
  const [running, setRunning] = useState(true);

  useTicker(running, () => setRemaining((value) => (value > 0 ? value - 1 : 0)));

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const progress = 1 - remaining / total;
  const circumference = 2 * Math.PI * 108;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-background/95 mesh-bg p-6 pb-10 pt-12 animate-float-in">
      <div className="flex w-full max-w-md items-center justify-between">
        <button onClick={onClose} className="glass grid size-11 place-items-center rounded-full">
          <CloseIcon />
        </button>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones.bg} ${tones.text}`}
        >
          {category.emoji} {category.name}
        </span>
        <div className="size-11" />
      </div>

      <div className="flex flex-col items-center text-center">
        <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-cyan">Enfoque</p>
        <h2 className="mt-2 max-w-xs text-balance font-display text-2xl font-bold">{task.title}</h2>

        <div className="relative mt-10 grid size-72 place-items-center">
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 232 232">
            <circle
              cx="116"
              cy="116"
              r="108"
              fill="none"
              stroke="oklch(1 0 0 / 0.08)"
              strokeWidth="6"
            />
            <circle
              cx="116"
              cy="116"
              r="108"
              fill="none"
              stroke="url(#g1)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
              style={{ transition: "stroke-dashoffset 1s linear" }}
            />
            <defs>
              <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="oklch(0.72 0.24 350)" />
                <stop offset="50%" stopColor="oklch(0.65 0.24 295)" />
                <stop offset="100%" stopColor="oklch(0.82 0.17 200)" />
              </linearGradient>
            </defs>
          </svg>
          <div className="text-center">
            <p className="font-arcade text-6xl tracking-tight text-foreground">
              {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
            </p>
            <p className="mt-2 font-arcade text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              {running ? "En curso" : "En pausa"}
            </p>
          </div>
        </div>
      </div>

      <div className="flex w-full max-w-md items-center justify-center gap-3">
        <button
          onClick={() => setRemaining(total)}
          className="glass grid h-14 w-14 place-items-center rounded-2xl"
          aria-label="Reiniciar"
        >
          <ResetIcon />
        </button>
        <button
          onClick={() => setRunning((value) => !value)}
          className="flex h-16 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-neon-pink to-neon-violet text-base font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)]"
        >
          {running ? <PauseIcon /> : <PlayIcon className="size-5" />}
          {running ? "Pausar" : "Reanudar"}
        </button>
        <button
          onClick={() => {
            void tasksRepo.complete(task.id);
            onClose();
          }}
          className="glass grid h-14 w-14 place-items-center rounded-2xl text-neon-lime"
          aria-label="Completar"
        >
          <CheckIcon className="size-5" />
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ICONS — single-source SVGs                                                 */
/* -------------------------------------------------------------------------- */

type IconProps = { className?: string };

const CheckIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);
const SkipIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
const ClockIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const PlayIcon = ({ className = "size-5" }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M8 5v14l11-7z" />
  </svg>
);
const PauseIcon = ({ className = "size-5" }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);
const ResetIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M3 12a9 9 0 109-9" />
    <path d="M3 3v6h6" />
  </svg>
);
const PlusIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const SparkIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
  </svg>
);
const CalendarIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="3.5" y="5" width="17" height="16" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);
const LoopIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M17 4l3 3-3 3" />
    <path d="M4 11V9a3 3 0 013-3h13" />
    <path d="M7 20l-3-3 3-3" />
    <path d="M20 13v2a3 3 0 01-3 3H4" />
  </svg>
);
const SearchIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);
const BellIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M6 16V11a6 6 0 1112 0v5l1.5 2H4.5z" />
    <path d="M10 21a2 2 0 004 0" />
  </svg>
);
const CloseIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
const ArrowIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
