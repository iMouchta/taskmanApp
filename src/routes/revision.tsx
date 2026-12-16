import { createFileRoute, Link } from "@tanstack/react-router";
import { useReducer, useRef, useState } from "react";

import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { Button, undoToast } from "@/components/ui";
import { startFocus } from "@/data/focusTimer";
import { useDayScore, useHabitsForDay, useNow, useRoutines, useTasks } from "@/data/hooks";
import { logsRepo, tasksRepo } from "@/data/repos";
import {
  buildDeck,
  deckReducer,
  describeDirection,
  initialDeck,
  isDirectionEnabled,
  type DeckCard,
  type DeckDirection,
  type DeckState,
} from "@/domain/deck";
import { blockAt, versionAt } from "@/domain/habits";
import type { Habit } from "@/domain/schemas";
import { timeOfDay, type LogicalDate, type TimeSettings } from "@/domain/time";

export const Route = createFileRoute("/revision")({
  head: () => ({ meta: [{ title: "Flux — Revisión rápida" }] }),
  component: ReviewRoute,
});

/** Umbrales del SPEC §11.7: 30 % del lado o más de 0,5 px/ms. */
const RATIO = 0.3;
const SPEED = 0.5;
const MAX_ROTATION = 14;

function ReviewRoute() {
  return <AppShell title="Revisión">{(context) => <Review {...context} />}</AppShell>;
}

function Review({ settings, time, today }: ShellContext) {
  const tasks = useTasks();
  const states = useHabitsForDay(today, time);
  const routines = useRoutines();
  const now = useNow(60_000);

  const block = blockAt(timeOfDay(now, time.timezone), settings.blockBounds);

  if (tasks === undefined || states === undefined || routines === undefined) {
    return <p className="text-xs text-muted-foreground">Preparando el mazo…</p>;
  }

  // El mazo se arma al entrar y luego vive en el reducer del componente de
  // abajo, que lo recibe como estado inicial: así no hace falta setState en un
  // efecto ni se rearma solo mientras se revisa.
  const pending = states.filter((state) => state.due && state.credit < 1);
  const cards = buildDeck({
    tasks,
    habits: pending.map((state) => ({
      habit: state.habit,
      inCurrentBlock:
        routines.find((routine) => routine.id === state.habit.routineId)?.block === block,
    })),
    todayDate: today,
    nowTime: timeOfDay(now, time.timezone),
    block,
  });

  return (
    <DeckScreen
      cards={cards}
      habits={states.map((state) => state.habit)}
      today={today}
      settings={time}
    />
  );
}

function DeckScreen({
  cards,
  habits,
  today,
  settings,
}: {
  cards: DeckCard[];
  habits: Habit[];
  today: LogicalDate;
  settings: TimeSettings;
}) {
  const [deck, dispatch] = useReducer(deckReducer, cards, initialDeck);
  const score = useDayScore(today, settings);

  const habitsById = new Map(habits.map((habit) => [habit.id, habit]));
  const top = deck.cards[0] ?? null;

  const apply = async (card: DeckCard, direction: DeckDirection) => {
    if (card.kind === "task") {
      if (direction === "right") {
        await tasksRepo.complete(card.refId);
        undoToast("Completada", () => undo(card, direction));
      } else if (direction === "left") {
        await tasksRepo.postpone(card.refId, today);
        undoToast("Para mañana", () => undo(card, direction));
      } else if (direction === "up") {
        await tasksRepo.start(card.refId);
        await startFocus({
          target: { kind: "task", taskId: card.refId },
          durationMin: card.timerMinutes ?? 25,
          title: card.title,
        });
      } else {
        await tasksRepo.discard(card.refId);
        undoToast("Descartada", () => undo(card, direction));
      }
      return;
    }

    const habit = habitsById.get(card.refId);
    if (!habit) return;

    if (direction === "right") {
      await logsRepo.add(
        { habitId: habit.id, date: today, value: targetValue(habit, today) },
        today,
      );
      undoToast("Hecho", () => undo(card, direction));
    } else if (direction === "up" && card.timerMinutes !== null) {
      await startFocus({
        target: { kind: "habit", habitId: habit.id },
        durationMin: card.timerMinutes,
        title: habit.name,
      });
    }
    // "Hoy no" y "Saltar" no escriben nada.
  };

  const undo = async (card: DeckCard, direction: DeckDirection) => {
    dispatch({ type: "undo" });
    if (card.kind === "task") {
      if (direction === "right" || direction === "down") await tasksRepo.reopen(card.refId);
      if (direction === "left") await tasksRepo.update(card.refId, { scheduledDate: today });
      return;
    }
    if (direction === "right") {
      const logs = await logsRepo.forHabitOn(card.refId, today);
      for (const log of logs) await logsRepo.remove(log.id);
    }
  };

  const undoLast = () => {
    const last = deck.history.at(-1);
    if (last) void undo(last.card, last.direction);
  };

  const swipe = (direction: DeckDirection) => {
    if (!top || !isDirectionEnabled(top, direction)) return;
    navigator.vibrate?.(10);
    dispatch({ type: "swipe", direction });
    void apply(top, direction);
  };

  if (deck.cards.length === 0) {
    return (
      <div className="flex flex-col items-center gap-6 pt-10 text-center">
        <p className="font-display text-2xl tracking-[0.04em] text-foreground">Listo</p>
        <p className="text-sm text-muted-foreground">
          Puntaje de hoy:{" "}
          <span className="text-foreground">
            {score?.percent === null || score === undefined
              ? "—"
              : `${Math.round(score.percent)} %`}
          </span>
        </p>
        <div className="flex w-full flex-col gap-2">
          {deck.history.length > 0 && (
            <Button variant="outline" size="block" onClick={undoLast}>
              Deshacer último
            </Button>
          )}
          <Link
            to="/"
            className="flex min-h-12 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
          >
            Volver a Hoy
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Deck state={deck} onSwipe={swipe} />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => swipe("left")}>
          {top ? describeDirection(top, "left") : "Pasar"}
        </Button>
        <Button variant="accent" onClick={() => swipe("right")}>
          {top ? describeDirection(top, "right") : "Hecho"}
        </Button>
        <Button
          variant="outline"
          disabled={top ? !isDirectionEnabled(top, "up") : true}
          onClick={() => swipe("up")}
        >
          {top ? describeDirection(top, "up") : "Empezar"}
        </Button>
        <Button variant="ghost" onClick={() => swipe("down")}>
          {top ? describeDirection(top, "down") : "Saltar"}
        </Button>
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Quedan {deck.cards.length}</span>
        <button
          type="button"
          disabled={deck.history.length === 0}
          onClick={undoLast}
          className="min-h-11 rounded-lg px-3 text-foreground/70 disabled:opacity-30"
        >
          Deshacer último
        </button>
      </div>
    </div>
  );
}

function targetValue(habit: Habit, date: LogicalDate): number {
  const measure = versionAt(habit, date)?.measure;
  if (measure?.kind === "duration") return measure.targetMin;
  if (measure?.kind === "count") return measure.target;
  return 1;
}

function Deck({
  state,
  onSwipe,
}: {
  state: DeckState;
  onSwipe: (direction: DeckDirection) => void;
}) {
  const visible = state.cards.slice(0, 3);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  // El tamaño se mide al empezar el arrastre y vive en el estado: el render no
  // puede leer refs.
  const [size, setSize] = useState({ width: 320, height: 420 });
  const start = useRef<{ x: number; y: number; time: number } | null>(null);

  const direction = drag ? directionOf(drag) : null;

  return (
    <div className="relative h-[60dvh] min-h-[320px]">
      {visible
        .map((card, index) => ({ card, index }))
        .reverse()
        .map(({ card, index }) => {
          const isTop = index === 0;
          const offset = isTop ? (drag ?? { x: 0, y: 0 }) : { x: 0, y: 0 };
          const rotation = isTop
            ? Math.max(-MAX_ROTATION, Math.min(MAX_ROTATION, (offset.x / size.width) * 28))
            : 0;

          return (
            <article
              key={card.id}
              className={`absolute inset-0 flex flex-col justify-between rounded-2xl border border-white/10 bg-card p-6 ${
                drag === null ? "motion-safe:transition-transform" : ""
              }`}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${
                  1 - index * 0.04
                }) translateY(${index * 10}px)`,
                zIndex: 10 - index,
              }}
              onPointerDown={(event) => {
                if (!isTop) return;
                const box = event.currentTarget.getBoundingClientRect();
                setSize({ width: box.width, height: box.height });
                start.current = { x: event.clientX, y: event.clientY, time: event.timeStamp };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!isTop || !start.current) return;
                setDrag({
                  x: event.clientX - start.current.x,
                  y: event.clientY - start.current.y,
                });
              }}
              onPointerUp={(event) => {
                if (!isTop || !start.current) return;
                const deltaX = event.clientX - start.current.x;
                const deltaY = event.clientY - start.current.y;
                const elapsed = Math.max(1, event.timeStamp - start.current.time);
                start.current = null;
                setDrag(null);

                const horizontal = Math.abs(deltaX) >= Math.abs(deltaY);
                const distance = horizontal ? Math.abs(deltaX) : Math.abs(deltaY);
                const limit = horizontal ? size.width * RATIO : size.height * RATIO;
                const speed = distance / elapsed;
                if (distance < limit && speed <= SPEED) return;

                onSwipe(
                  horizontal ? (deltaX > 0 ? "right" : "left") : deltaY < 0 ? "up" : "down",
                );
              }}
              onPointerCancel={() => {
                start.current = null;
                setDrag(null);
              }}
            >
              <header>
                <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                  {card.kind === "task" ? "Tarea" : "Hábito"}
                  {card.group === "overdue" ? " · vencida" : ""}
                </p>
                <h2 className="mt-3 text-xl leading-snug text-foreground">{card.title}</h2>
                {card.subtitle && (
                  <p className="mt-2 text-xs text-muted-foreground">{card.subtitle}</p>
                )}
              </header>

              {isTop && direction && (
                <p
                  className={`self-start rounded-full border px-3 py-1 text-[10px] uppercase tracking-widest ${
                    direction === "right"
                      ? "border-accent/60 text-accent"
                      : direction === "down" && card.kind === "task"
                        ? "border-destructive/60 text-destructive"
                        : "border-white/20 text-foreground/70"
                  }`}
                >
                  {describeDirection(card, direction)}
                </p>
              )}

              <footer className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Arrastra o usa los botones
              </footer>
            </article>
          );
        })}
    </div>
  );
}

function directionOf(drag: { x: number; y: number }): DeckDirection | null {
  if (Math.abs(drag.x) < 20 && Math.abs(drag.y) < 20) return null;
  if (Math.abs(drag.x) >= Math.abs(drag.y)) return drag.x > 0 ? "right" : "left";
  return drag.y < 0 ? "up" : "down";
}
