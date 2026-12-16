/**
 * Mazo de la revisión rápida — SPEC §11.7.
 *
 * Todo lo que decide el orden, qué permite cada tarjeta y cómo se deshace vive
 * aquí: puro, sin React ni reloj propio. La UI solo dibuja y escribe.
 */
import { isOverdue, isOpen } from "./tasks";
import type { Block, Habit, Task } from "./schemas";
import { versionAt } from "./habits";
import type { LogicalDate } from "./time";

export type DeckCardKind = "task" | "habit";

/** Por qué está la tarjeta en el mazo; también fija el orden. */
export type DeckGroup = "overdue" | "block" | "today" | "rest";

export type DeckCard = {
  /** `task:<id>` o `habit:<id>`: único dentro del mazo. */
  id: string;
  kind: DeckCardKind;
  refId: string;
  title: string;
  subtitle: string | null;
  group: DeckGroup;
  /** ↑ arriba: empezar (tarea) o temporizador (hábito de duración). */
  canStart: boolean;
  /** Minutos del temporizador, si la tarjeta lo permite. */
  timerMinutes: number | null;
};

export type DeckDirection = "right" | "left" | "up" | "down";

export type DeckEntry = {
  card: DeckCard;
  direction: DeckDirection;
  /** Posición que ocupaba, para devolverla al deshacer. */
  index: number;
};

export type DeckState = {
  /** Pendientes; la primera es la de arriba. */
  cards: DeckCard[];
  /** Acciones aplicadas, la última al final. */
  history: DeckEntry[];
};

export type DeckEvent =
  | { type: "swipe"; direction: DeckDirection }
  | { type: "undo" }
  | { type: "reset"; cards: DeckCard[] };

export type DeckInput = {
  tasks: Task[];
  /** Hábitos buenos debidos hoy y aún sin cumplir. */
  habits: Array<{ habit: Habit; inCurrentBlock: boolean }>;
  todayDate: LogicalDate;
  /** Hora local "HH:MM", para decidir qué tareas ya vencieron. */
  nowTime?: string | null;
  /** Bloque actual, solo para el subtítulo. */
  block?: Block | null;
};

const GROUP_ORDER: Record<DeckGroup, number> = {
  overdue: 0,
  block: 1,
  today: 2,
  rest: 3,
};

/**
 * Orden del mazo: tareas vencidas → hábitos del bloque actual → tareas de hoy
 * por hora → resto de hábitos debidos. Los hábitos malos no entran.
 */
export function buildDeck(input: DeckInput): DeckCard[] {
  const cards: DeckCard[] = [];

  for (const task of input.tasks) {
    if (!isOpen(task)) continue;
    const overdue = isOverdue(task, input.todayDate, input.nowTime ?? null);
    const forToday =
      task.scheduledDate === input.todayDate || task.dueDate === input.todayDate || overdue;
    if (!forToday) continue;

    cards.push({
      id: `task:${task.id}`,
      kind: "task",
      refId: task.id,
      title: task.title,
      subtitle: taskSubtitle(task, overdue),
      group: overdue ? "overdue" : "today",
      canStart: true,
      timerMinutes: task.estimateMin,
    });
  }

  for (const { habit, inCurrentBlock } of input.habits) {
    if (habit.polarity === "quit") continue;
    const version = versionAt(habit, input.todayDate);
    const minutes = version?.measure.kind === "duration" ? version.measure.targetMin : null;

    cards.push({
      id: `habit:${habit.id}`,
      kind: "habit",
      refId: habit.id,
      title: habit.name,
      subtitle: habitSubtitle(habit, input.todayDate),
      group: inCurrentBlock ? "block" : "rest",
      canStart: minutes !== null,
      timerMinutes: minutes,
    });
  }

  // Dentro de cada grupo, las tareas van por hora y luego por prioridad; los
  // hábitos conservan el orden en que llegaron (el de la pantalla Hoy).
  const taskOrder = new Map(input.tasks.map((task, index) => [task.id, index]));
  const rank = (card: DeckCard): number => {
    if (card.kind !== "task") return 0;
    const task = input.tasks.find((candidate) => candidate.id === card.refId);
    if (!task) return 0;
    const time = task.startTime === null ? 24 * 60 : minutesOf(task.startTime);
    return time * 10 + PRIORITY_RANK[task.priority];
  };

  return cards.sort((a, b) => {
    const byGroup = GROUP_ORDER[a.group] - GROUP_ORDER[b.group];
    if (byGroup !== 0) return byGroup;
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    return (taskOrder.get(a.refId) ?? 0) - (taskOrder.get(b.refId) ?? 0);
  });
}

const PRIORITY_RANK: Record<Task["priority"], number> = { high: 0, medium: 1, low: 2 };

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function taskSubtitle(task: Task, overdue: boolean): string | null {
  if (overdue) return task.dueDate ? `Vencida · plazo ${task.dueDate}` : "Vencida";
  if (task.startTime) return task.startTime;
  if (task.dueDate) return `Plazo ${task.dueDate}`;
  return null;
}

function habitSubtitle(habit: Habit, date: LogicalDate): string | null {
  const version = versionAt(habit, date);
  if (!version) return null;
  if (version.measure.kind === "duration") return `${version.measure.targetMin} min`;
  if (version.measure.kind === "count") {
    return `${version.measure.target} ${version.measure.unit}`;
  }
  return null;
}

export function initialDeck(cards: DeckCard[]): DeckState {
  return { cards, history: [] };
}

/** ¿Qué hace cada dirección? (SPEC §11.7, tabla de gestos). */
export function describeDirection(card: DeckCard, direction: DeckDirection): string {
  if (card.kind === "task") {
    if (direction === "right") return "Completar";
    if (direction === "left") return "Mañana";
    if (direction === "up") return "Empezar";
    return "Descartar";
  }
  if (direction === "right") return "Hecho";
  if (direction === "left") return "Hoy no";
  if (direction === "up") return "Temporizador";
  return "Saltar";
}

export function isDirectionEnabled(card: DeckCard, direction: DeckDirection): boolean {
  return direction === "up" ? card.canStart : true;
}

/**
 * Aplica un gesto. `down` en un hábito lo manda al final del mazo (saltar); en
 * una tarea lo saca (descartar). `undo` devuelve la tarjeta a su sitio.
 */
export function deckReducer(state: DeckState, event: DeckEvent): DeckState {
  if (event.type === "reset") return initialDeck(event.cards);

  if (event.type === "undo") {
    const last = state.history.at(-1);
    if (!last) return state;
    const cards = [...state.cards];
    // Si fue "saltar", la tarjeta está al final: se quita de ahí primero.
    const skipped = cards.findIndex((card) => card.id === last.card.id);
    if (skipped !== -1) cards.splice(skipped, 1);
    cards.splice(Math.min(last.index, cards.length), 0, last.card);
    return { cards, history: state.history.slice(0, -1) };
  }

  const [top, ...rest] = state.cards;
  if (!top) return state;
  if (!isDirectionEnabled(top, event.direction)) return state;

  const entry: DeckEntry = { card: top, direction: event.direction, index: 0 };
  const skip = event.direction === "down" && top.kind === "habit";

  return {
    cards: skip ? [...rest, top] : rest,
    history: [...state.history, entry],
  };
}

/** La tarjeta de arriba y las dos de atrás, para dibujar el mazo. */
export function visibleCards(state: DeckState, count = 3): DeckCard[] {
  return state.cards.slice(0, count);
}

export function isFinished(state: DeckState): boolean {
  return state.cards.length === 0;
}

/** Cuántas tarjetas se resolvieron (saltar no cuenta). */
export function resolvedCount(state: DeckState): number {
  return state.history.filter(
    (entry) => !(entry.direction === "down" && entry.card.kind === "habit"),
  ).length;
}
