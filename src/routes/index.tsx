import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  CATEGORIES,
  HABITS,
  ROUTINES,
  TASKS,
  USER,
  buildHabitHistory,
  type Task,
  type TaskStatus,
} from "@/lib/mock-data";
import { HabitHeatmap } from "@/components/habit-heatmap";
import {
  formatDay,
  getCategory,
  isoUtc,
  priorityLabel,
  statusLabel,
  todayIsoUtc,
  toneClasses,
} from "@/lib/task-utils";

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
  const [tab, setTab] = useState<Tab>("today");
  const [tasks, setTasks] = useState<Task[]>(TASKS);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showTimer, setShowTimer] = useState<string | null>(null);
  const [showVoice, setShowVoice] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  const updateStatus = (id: string, status: TaskStatus) =>
    setTasks((t) => t.map((x) => (x.id === id ? { ...x, status } : x)));

  const addTask = (t: Task) => setTasks((all) => [t, ...all]);

  const openTask = tasks.find((t) => t.id === openTaskId) ?? null;

  return (
    <div className="relative min-h-dvh mesh-bg text-foreground">
      {/* Phone-first container */}
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <TopBar />

        <main className="flex-1 px-5 pb-32 pt-2">
          {tab === "today" && (
            <TodayDeck
              tasks={tasks}
              onUpdateStatus={updateStatus}
              onOpen={setOpenTaskId}
              onStartTimer={(id) => setShowTimer(id)}
            />
          )}
          {tab === "calendar" && <CalendarView tasks={tasks} onOpen={setOpenTaskId} />}
          {tab === "routines" && <RoutinesView />}
          {tab === "search" && (
            <SearchView
              tasks={tasks}
              onOpen={setOpenTaskId}
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
            />
          )}
          {tab === "me" && <ProfileView tasks={tasks} />}
        </main>

        <BottomNav tab={tab} setTab={setTab} onCreate={() => setShowCreate(true)} />
      </div>

      {/* Overlays */}
      {openTask && (
        <TaskDetail
          task={openTask}
          onClose={() => setOpenTaskId(null)}
          onStatus={(s) => updateStatus(openTask.id, s)}
          onTimer={() => {
            setShowTimer(openTask.id);
            setOpenTaskId(null);
          }}
          onVoice={() => setShowVoice(true)}
        />
      )}
      {showCreate && (
        <CreateTaskSheet
          onClose={() => setShowCreate(false)}
          onCreate={(t) => {
            addTask(t);
            setShowCreate(false);
          }}
        />
      )}
      {showTimer && (
        <FocusTimer
          task={tasks.find((t) => t.id === showTimer)!}
          onClose={() => setShowTimer(null)}
        />
      )}
      {showVoice && <VoiceNote onClose={() => setShowVoice(false)} />}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Top bar                                                                    */
/* -------------------------------------------------------------------------- */

function TopBar() {
  const now = new Date();
  const dateStr = now.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <header className="flex items-center justify-between px-5 pb-3 pt-8">
      <div className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-neon-pink to-neon-violet text-base font-semibold text-primary-foreground shadow-[var(--shadow-glow-pink)]">
          {USER.initial}
        </div>
        <div className="min-w-0">
          <p className="font-arcade text-[11px] uppercase leading-none tracking-[0.25em] text-muted-foreground">
            Hola, {USER.name}
          </p>
          <p className="mt-1 truncate text-sm font-medium text-foreground/90 first-letter:uppercase">
            {dateStr}
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label="Notificaciones"
        className="glass relative grid size-11 place-items-center rounded-full text-foreground/80"
      >
        <BellIcon />
        <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-neon-pink animate-pulse-soft" />
      </button>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* TODAY — gesture deck                                                       */
/* -------------------------------------------------------------------------- */

function TodayDeck({
  tasks,
  onUpdateStatus,
  onOpen,
  onStartTimer,
}: {
  tasks: Task[];
  onUpdateStatus: (id: string, s: TaskStatus) => void;
  onOpen: (id: string) => void;
  onStartTimer: (id: string) => void;
}) {
  const todayIso = todayIsoUtc();
  const todayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.date === todayIso)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [tasks, todayIso],
  );
  const pending = todayTasks.filter((t) => t.status !== "completed");
  const done = todayTasks.filter((t) => t.status === "completed").length;
  const total = todayTasks.length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  const [index, setIndex] = useState(0);
  const current = pending[index];
  const next = pending[index + 1];
  const after = pending[index + 2];

  const handleAction = (action: "complete" | "skip" | "start" | "postpone") => {
    if (!current) return;
    if (action === "complete") onUpdateStatus(current.id, "completed");
    if (action === "start") onUpdateStatus(current.id, "in_progress");
    setIndex((i) => Math.min(i + 1, pending.length));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Hero summary */}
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
            <p className="font-arcade text-2xl leading-none text-neon-lime">{pct}%</p>
            <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              {done}/{total}
            </p>
          </div>
        </div>
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-neon-pink via-neon-violet to-neon-cyan transition-[width] duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      {/* Deck */}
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
            onAction={handleAction}
            onOpen={() => onOpen(current.id)}
            onTimer={() => onStartTimer(current.id)}
          />
        ) : (
          <EmptyDeck />
        )}
      </section>

      {/* Action buttons */}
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

      {/* Quick hint */}
      <p className="text-center font-arcade text-xs uppercase tracking-[0.3em] text-muted-foreground">
        Desliza · toca · respira
      </p>
    </div>
  );
}

function SwipeCard({
  task,
  onAction,
  onOpen,
  onTimer,
}: {
  task: Task;
  onAction: (a: "complete" | "skip" | "start" | "postpone") => void;
  onOpen: () => void;
  onTimer: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [exiting, setExiting] = useState<null | "left" | "right" | "up" | "down">(null);
  const cat = getCategory(task.categoryId);
  const tones = toneClasses(cat.tone);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (exiting) return;
    start.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    setDrag({ x: e.clientX - start.current.x, y: e.clientY - start.current.y });
  };
  const finish = () => {
    if (!start.current) return;
    const { x, y } = drag;
    const absX = Math.abs(x),
      absY = Math.abs(y);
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
    start.current = null;
    setDragging(false);
  };

  const rotate = drag.x / 18;
  const completeHint = drag.x > 40;
  const skipHint = drag.x < -40;
  const startHint = drag.y < -40 && Math.abs(drag.y) > Math.abs(drag.x);
  const postponeHint = drag.y > 40 && Math.abs(drag.y) > Math.abs(drag.x);

  return (
    <div
      ref={ref}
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
      {/* Swipe-hint badges */}
      <HintBadge show={completeHint} pos="left" tone="lime" label="Completar" />
      <HintBadge show={skipHint} pos="right" tone="pink" label="Saltar" />
      <HintBadge show={startHint} pos="bottom" tone="cyan" label="Empezar" />
      <HintBadge show={postponeHint} pos="top" tone="amber" label="Posponer" />

      <div className="flex items-start justify-between">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones.bg} ${tones.text}`}
        >
          <span>{cat.emoji}</span> {cat.name}
        </span>
        <span className="font-arcade text-sm uppercase tracking-widest text-foreground/60">
          {task.startTime}
        </span>
      </div>

      <h2 className="mt-6 font-display text-[2rem] font-bold leading-[1.05] tracking-tight text-balance">
        {task.title}
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-foreground/70 text-pretty">
        {task.description}
      </p>

      <div className="absolute inset-x-6 bottom-6 space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Pill label="Duración" value={`${task.durationMin}m`} />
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
      style={{
        opacity: show ? 1 : 0,
        transform: `${posClass.includes("translate") ? "" : ""} scale(${show ? 1 : 0.85})`,
      }}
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

function CalendarView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const todayIso = todayIsoUtc();
  const [selected, setSelected] = useState(todayIso);

  const days = useMemo(() => {
    const arr: { iso: string; date: Date }[] = [];
    const base = new Date();
    base.setUTCDate(base.getUTCDate() - 3);
    for (let i = 0; i < 14; i++) {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() + i);
      arr.push({ iso: isoUtc(d), date: d });
    }
    return arr;
  }, []);

  const dayTasks = tasks
    .filter((t) => t.date === selected)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <div className="flex flex-col gap-5">
      <header className="animate-float-in">
        <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-cyan">Agenda</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight first-letter:uppercase">
          {formatDay(selected)}
        </h1>
      </header>

      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <div className="flex gap-2.5">
          {days.map(({ iso, date }) => {
            const has = tasks.some((t) => t.date === iso);
            const active = iso === selected;
            const isToday = iso === todayIso;
            return (
              <button
                key={iso}
                onClick={() => setSelected(iso)}
                className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-2xl px-2 py-3 transition ${
                  active
                    ? "bg-gradient-to-b from-neon-pink to-neon-violet text-primary-foreground shadow-[var(--shadow-glow-pink)]"
                    : "glass text-foreground/80"
                }`}
              >
                <span className="font-arcade text-[10px] uppercase tracking-widest opacity-80">
                  {date.toLocaleDateString("es-ES", { weekday: "short" }).slice(0, 3)}
                </span>
                <span className="text-xl font-semibold">{date.getDate()}</span>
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
          dayTasks.map((t) => <TimelineRow key={t.id} task={t} onOpen={() => onOpen(t.id)} />)
        )}
      </section>
    </div>
  );
}

function TimelineRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const cat = getCategory(task.categoryId);
  const tones = toneClasses(cat.tone);
  const completed = task.status === "completed";
  return (
    <button
      onClick={onOpen}
      className="glass flex w-full items-stretch gap-3 rounded-2xl p-3 text-left active:scale-[0.99]"
    >
      <div className="flex w-12 shrink-0 flex-col items-center justify-center">
        <span className="font-arcade text-sm text-foreground/80">{task.startTime}</span>
        <span className="mt-1 font-arcade text-[10px] text-muted-foreground">
          {task.durationMin}m
        </span>
      </div>
      <div className={`w-px shrink-0 ${tones.bg}`} />
      <div className="min-w-0 flex-1 py-1">
        <div className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${tones.dot}`} />
          <span className="font-arcade text-[10px] uppercase tracking-widest text-foreground/60">
            {cat.name}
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
  return <span className="size-7 rounded-full border border-white/15" />;
}

/* -------------------------------------------------------------------------- */
/* ROUTINES                                                                   */
/* -------------------------------------------------------------------------- */

function RoutinesView() {
  const history = useMemo(() => buildHabitHistory(119), []);
  const [habitId, setHabitId] = useState<string | null>(null);

  // Compute current streak (consecutive days from today with at least one completion or all if filter)
  const { current, best } = useMemo(() => {
    const isCompleted = (d: (typeof history)[number]) =>
      habitId ? !!d.done[habitId] : Object.values(d.done).some(Boolean);
    let cur = 0;
    let max = 0;
    let run = 0;
    for (let i = 0; i < history.length; i++) {
      if (isCompleted(history[i])) run++;
      else {
        if (run > max) max = run;
        run = 0;
      }
    }
    if (run > max) max = run;
    // current streak from the last day backwards
    for (let i = history.length - 1; i >= 0; i--) {
      if (isCompleted(history[i])) cur++;
      else break;
    }
    return { current: cur, best: max };
  }, [history, habitId]);

  const todayIso = history[history.length - 1]?.date;
  const todayDone = history[history.length - 1]?.done ?? {};

  return (
    <div className="flex flex-col gap-6">
      <header className="animate-float-in">
        <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Rutinas</p>
        <h1 className="mt-2 font-display text-2xl tracking-[0.04em]">tus hábitos</h1>
        <p className="mt-1 text-xs text-foreground/60">la constancia se mide en cuadros.</p>
      </header>

      {/* Streak stats */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Racha actual
          </p>
          <p className="mt-2 font-display text-3xl tracking-[0.04em] text-accent">
            {String(current).padStart(2, "0")}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">días</p>
        </div>
        <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Mejor racha</p>
          <p className="mt-2 font-display text-3xl tracking-[0.04em] text-foreground">
            {String(best).padStart(2, "0")}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">días</p>
        </div>
      </section>

      {/* Filter chips */}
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
          {HABITS.map((h) => {
            const active = habitId === h.id;
            return (
              <button
                key={h.id}
                onClick={() => setHabitId(active ? null : h.id)}
                className={`shrink-0 rounded-md border px-3 py-1.5 text-[11px] uppercase tracking-widest transition ${
                  active
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                <span className="mr-1">{h.emoji}</span>
                {h.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Heatmap card */}
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Últimas 17 semanas
          </p>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {habitId ? HABITS.find((h) => h.id === habitId)?.name : "todos los hábitos"}
          </p>
        </div>
        <HabitHeatmap history={history} habits={HABITS} habitId={habitId} />
      </section>

      {/* Today's habits — quick check */}
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Hoy</p>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{todayIso}</p>
        </div>
        <ul className="space-y-2">
          {HABITS.map((h) => {
            const ok = !!todayDone[h.id];
            return (
              <li
                key={h.id}
                className="flex items-center gap-3 rounded-md border border-white/5 bg-white/[0.02] px-3 py-2"
              >
                <span
                  className={`grid size-5 place-items-center rounded-[3px] border ${
                    ok
                      ? "bg-accent/80 border-accent text-accent-foreground"
                      : "border-white/15 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <span className="flex-1 text-sm text-foreground/90">
                  <span className="mr-2 text-foreground/60">{h.emoji}</span>
                  {h.name}
                </span>
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  {h.schedule}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Classic routines list, condensed */}
      <section>
        <p className="mb-3 text-[10px] uppercase tracking-widest text-muted-foreground">
          Rituales por franja
        </p>
        <div className="space-y-3">
          {ROUTINES.map((r) => {
            const total = r.steps.length;
            const done = r.steps.filter((s) => s.done).length;
            const pct = Math.round((done / total) * 100);
            return (
              <article key={r.id} className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
                <header className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                      {r.schedule}
                    </p>
                    <h3 className="mt-1 text-sm font-semibold text-foreground/95">
                      <span className="mr-2 text-foreground/60">{r.emoji}</span>
                      {r.name}
                    </h3>
                  </div>
                  <span className="text-xs tabular-nums text-foreground/80">{pct}%</span>
                </header>
                <div className="mt-3 h-[3px] w-full overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <ul className="mt-3 space-y-1.5">
                  {r.steps.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 text-xs">
                      <span
                        className={`grid size-4 place-items-center rounded-[3px] border ${
                          s.done
                            ? "bg-accent/80 border-accent text-accent-foreground"
                            : "border-white/15 text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                      <span
                        className={
                          s.done ? "text-foreground/50 line-through" : "text-foreground/85"
                        }
                      >
                        {s.label}
                      </span>
                      <span className="ml-auto text-[10px] uppercase tracking-widest text-muted-foreground">
                        {s.minutes}m
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SEARCH + Categories filter                                                 */
/* -------------------------------------------------------------------------- */

function SearchView({
  tasks,
  onOpen,
  categoryFilter,
  setCategoryFilter,
}: {
  tasks: Task[];
  onOpen: (id: string) => void;
  categoryFilter: string | null;
  setCategoryFilter: (id: string | null) => void;
}) {
  const [q, setQ] = useState("");

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    return tasks.filter((t) => {
      if (categoryFilter && t.categoryId !== categoryFilter) return false;
      if (!term) return true;
      return (
        t.title.toLowerCase().includes(term) ||
        t.description.toLowerCase().includes(term) ||
        statusLabel(t.status).toLowerCase().includes(term) ||
        getCategory(t.categoryId).name.toLowerCase().includes(term)
      );
    });
  }, [q, tasks, categoryFilter]);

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
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Título, nota, categoría, estado…"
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
          {CATEGORIES.map((c) => {
            const t = toneClasses(c.tone);
            const active = categoryFilter === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setCategoryFilter(active ? null : c.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  active ? `${t.bg} ${t.text} ring-1 ${t.ring}` : "glass text-foreground/70"
                }`}
              >
                <span>{c.emoji}</span>
                {c.name}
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
          results.map((t) => <ResultRow key={t.id} task={t} onOpen={() => onOpen(t.id)} />)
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

function ResultRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const cat = getCategory(task.categoryId);
  const t = toneClasses(cat.tone);
  return (
    <button
      onClick={onOpen}
      className="glass flex w-full items-center gap-3 rounded-2xl p-3 text-left active:scale-[0.99]"
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${t.bg} ${t.text}`}>
        {cat.emoji}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{task.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {cat.name} · {formatDay(task.date)} · {task.startTime}
        </p>
      </div>
      <StatusGlyph status={task.status} />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* PROFILE                                                                    */
/* -------------------------------------------------------------------------- */

function ProfileView({ tasks }: { tasks: Task[] }) {
  const completed = tasks.filter((t) => t.status === "completed").length;
  return (
    <div className="flex flex-col gap-5">
      <header className="animate-float-in flex items-center gap-4">
        <div className="grid size-16 place-items-center rounded-3xl bg-gradient-to-br from-neon-pink to-neon-violet text-2xl font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)]">
          {USER.initial}
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold leading-tight">{USER.name}</h1>
          <p className="text-sm text-foreground/70">Constancia que se nota</p>
        </div>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <StatCard label="Racha" value={`${USER.streak}d`} tone="pink" />
        <StatCard label="Esta semana" value={`${USER.weeklyDone}/${USER.weeklyGoal}`} tone="cyan" />
        <StatCard label="Completadas" value={String(completed)} tone="lime" />
      </section>

      <section className="glass rounded-3xl p-5">
        <h3 className="font-arcade text-[10px] uppercase tracking-widest text-neon-cyan">
          Preferencias
        </h3>
        <ul className="mt-3 divide-y divide-white/5">
          {[
            { label: "Notificaciones", value: "Activas" },
            { label: "Idioma", value: "Español" },
            { label: "Tema", value: "Arcade noche" },
            { label: "Voz para notas", value: "Activada" },
          ].map((p) => (
            <li key={p.label} className="flex items-center justify-between py-3">
              <span className="text-sm text-foreground/85">{p.label}</span>
              <span className="text-sm text-foreground/55">{p.value}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass rounded-3xl p-5">
        <h3 className="font-arcade text-[10px] uppercase tracking-widest text-neon-lime">
          Categorías
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => {
            const t = toneClasses(c.tone);
            return (
              <span
                key={c.id}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${t.bg} ${t.text}`}
              >
                <span>{c.emoji}</span> {c.name}
              </span>
            );
          })}
          <button className="glass-soft rounded-full px-3 py-1.5 text-xs font-semibold text-foreground/80">
            + Nueva
          </button>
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
  const t = toneClasses(tone);
  return (
    <div className="glass rounded-2xl p-4">
      <p className={`font-arcade text-[10px] uppercase tracking-widest ${t.text}`}>{label}</p>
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
  onCreate,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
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
        {USER.initial}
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
      <div onClick={(e) => e.stopPropagation()} className="mx-auto w-full max-w-md animate-pop-in">
        {children}
      </div>
    </div>
  );
}

function TaskDetail({
  task,
  onClose,
  onStatus,
  onTimer,
  onVoice,
}: {
  task: Task;
  onClose: () => void;
  onStatus: (s: TaskStatus) => void;
  onTimer: () => void;
  onVoice: () => void;
}) {
  const cat = getCategory(task.categoryId);
  const t = toneClasses(cat.tone);
  return (
    <Sheet onClose={onClose}>
      <div className="glass-strong max-h-[88dvh] overflow-y-auto rounded-t-[2rem] p-6 shadow-[var(--shadow-glass)]">
        <div className="mx-auto mb-4 h-1 w-12 rounded-full bg-white/20" />

        <div className="flex items-start justify-between">
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${t.bg} ${t.text}`}
          >
            {cat.emoji} {cat.name}
          </span>
          <span className="font-arcade text-sm uppercase tracking-widest text-foreground/60">
            {task.startTime} · {task.durationMin}m
          </span>
        </div>

        <h2 className="mt-5 font-display text-3xl font-bold leading-tight text-balance">
          {task.title}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-foreground/75">{task.description}</p>

        <div className="mt-5 grid grid-cols-3 gap-2">
          {(["pending", "in_progress", "completed"] as TaskStatus[]).map((s) => {
            const active = task.status === s;
            return (
              <button
                key={s}
                onClick={() => onStatus(s)}
                className={`rounded-2xl px-2 py-3 text-xs font-semibold transition ${
                  active
                    ? "bg-gradient-to-br from-neon-pink to-neon-violet text-primary-foreground"
                    : "glass-soft text-foreground/80"
                }`}
              >
                {statusLabel(s)}
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          <p className="font-arcade text-[10px] uppercase tracking-widest text-neon-cyan">
            Notas y recordatorios
          </p>
          <div className="mt-2 space-y-2">
            {(task.notes ?? ["Aún no hay notas. Añade una con voz o texto."]).map((n, i) => (
              <div key={i} className="glass-soft rounded-xl p-3 text-sm text-foreground/85">
                {n}
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={onVoice}
              className="glass-soft flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-medium"
            >
              <MicIcon className="size-4 text-neon-pink" /> Nota de voz
            </button>
            <button className="glass-soft flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-medium">
              <BellIcon className="size-4 text-neon-amber" /> Recordatorio
            </button>
          </div>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            onClick={onClose}
            className="glass-soft flex-1 rounded-2xl py-3.5 text-sm font-semibold"
          >
            Cerrar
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
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (t: Task) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [status, setStatus] = useState<TaskStatus>("pending");

  const submit = () => {
    if (!title.trim()) return;
    onCreate({
      id: `t-${Date.now()}`,
      title: title.trim(),
      description: description.trim() || "Sin descripción.",
      status,
      priority,
      categoryId,
      date: todayIsoUtc(),
      startTime: new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }),
      durationMin: 30,
    });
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
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título"
            className="w-full rounded-2xl glass-soft px-4 py-3 text-lg font-semibold placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-neon-pink/50"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción (opcional)"
            rows={3}
            className="w-full resize-none rounded-2xl glass-soft px-4 py-3 text-sm placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-neon-cyan/40"
          />

          <div>
            <p className="font-arcade mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              Categoría
            </p>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const tones = toneClasses(c.tone);
                const active = categoryId === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setCategoryId(c.id)}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${tones.bg} ${tones.text} ring-1 ${tones.ring}`
                        : "glass-soft text-foreground/75"
                    }`}
                  >
                    <span>{c.emoji}</span> {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="font-arcade mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                Prioridad
              </p>
              <div className="flex gap-1.5">
                {(["low", "medium", "high"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPriority(p)}
                    className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
                      priority === p
                        ? "bg-gradient-to-br from-neon-amber to-neon-pink text-primary-foreground"
                        : "glass-soft text-foreground/70"
                    }`}
                  >
                    {priorityLabel(p)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="font-arcade mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                Estado
              </p>
              <div className="flex gap-1.5">
                {(["pending", "in_progress", "completed"] as TaskStatus[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setStatus(s)}
                    className={`flex-1 rounded-xl py-2 text-[11px] font-semibold transition ${
                      status === s
                        ? "bg-gradient-to-br from-neon-cyan to-neon-violet text-primary-foreground"
                        : "glass-soft text-foreground/70"
                    }`}
                  >
                    {statusLabel(s).split(" ")[0]}
                  </button>
                ))}
              </div>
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

function FocusTimer({ task, onClose }: { task: Task; onClose: () => void }) {
  const cat = getCategory(task.categoryId);
  const t = toneClasses(cat.tone);
  const total = task.durationMin * 60;
  const [remaining, setRemaining] = useState(total);
  const [running, setRunning] = useState(true);
  const tick = useRef<number | null>(null);

  useEffect(() => {
    if (tick.current) window.clearInterval(tick.current);
    if (running) {
      tick.current = window.setInterval(() => {
        setRemaining((r) => (r > 0 ? r - 1 : 0));
      }, 1000) as unknown as number;
    }
    return () => {
      if (tick.current) window.clearInterval(tick.current);
    };
  }, [running]);

  const m = Math.floor(remaining / 60);
  const s = remaining % 60;
  const pct = 1 - remaining / total;
  const C = 2 * Math.PI * 108;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-background/95 mesh-bg p-6 pb-10 pt-12 animate-float-in">
      <div className="flex w-full max-w-md items-center justify-between">
        <button onClick={onClose} className="glass grid size-11 place-items-center rounded-full">
          <CloseIcon />
        </button>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${t.bg} ${t.text}`}
        >
          {cat.emoji} {cat.name}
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
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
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
              {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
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
          onClick={() => setRunning((r) => !r)}
          className="flex h-16 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-neon-pink to-neon-violet text-base font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)]"
        >
          {running ? <PauseIcon /> : <PlayIcon className="size-5" />}
          {running ? "Pausar" : "Reanudar"}
        </button>
        <button
          onClick={onClose}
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
/* VOICE NOTE                                                                 */
/* -------------------------------------------------------------------------- */

function VoiceNote({ onClose }: { onClose: () => void }) {
  return (
    <Sheet onClose={onClose}>
      <div className="glass-strong rounded-t-[2rem] p-8 text-center">
        <div className="mx-auto mb-5 h-1 w-12 rounded-full bg-white/20" />
        <p className="font-arcade text-[11px] uppercase tracking-[0.3em] text-neon-pink">
          Nota de voz
        </p>
        <h2 className="mt-2 font-display text-2xl font-bold">Te estoy escuchando…</h2>

        <div className="my-8 flex items-end justify-center gap-1.5">
          {[10, 28, 16, 40, 22, 34, 12, 30, 18, 26].map((h, i) => (
            <span
              key={i}
              className="w-1.5 rounded-full bg-gradient-to-t from-neon-pink to-neon-cyan animate-pulse-soft"
              style={{ height: `${h * 1.6}px`, animationDelay: `${i * 80}ms` }}
            />
          ))}
        </div>

        <p className="mx-auto max-w-xs text-sm italic text-foreground/75">
          “Comprar regalo para Laura antes del viernes y reservar mesa para la cena del sábado…”
        </p>

        <div className="mt-8 flex gap-2">
          <button
            onClick={onClose}
            className="glass-soft flex-1 rounded-2xl py-3 text-sm font-semibold"
          >
            Cancelar
          </button>
          <button
            onClick={onClose}
            className="flex-[1.4] rounded-2xl bg-gradient-to-r from-neon-pink to-neon-violet py-3 text-sm font-bold text-primary-foreground shadow-[var(--shadow-glow-pink)]"
          >
            Guardar nota
          </button>
        </div>
      </div>
    </Sheet>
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
const MicIcon = ({ className = "size-5" }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="9" y="3" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0014 0M12 18v3" />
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
