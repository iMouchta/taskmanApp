import { describe, expect, it } from "vitest";

import {
  buildDeck,
  deckReducer,
  describeDirection,
  initialDeck,
  isDirectionEnabled,
  isFinished,
  resolvedCount,
  visibleCards,
  type DeckCard,
} from "../deck";
import { asLogicalDate } from "../time";

import { habit, task } from "./fixtures";

const TODAY = asLogicalDate("2026-12-02");

function card(overrides: Partial<DeckCard> = {}): DeckCard {
  return {
    id: "task:1",
    kind: "task",
    refId: "1",
    title: "Tarea",
    subtitle: null,
    group: "today",
    canStart: true,
    timerMinutes: 30,
    ...overrides,
  };
}

describe("buildDeck (SPEC §11.7)", () => {
  it("ordena vencidas, hábitos del bloque, tareas de hoy y el resto", () => {
    const cards = buildDeck({
      tasks: [
        task({ id: "t-hoy", title: "Hoy", scheduledDate: TODAY, startTime: "15:00" }),
        task({ id: "t-vencida", title: "Vencida", dueDate: asLogicalDate("2026-12-01") }),
        task({ id: "t-manana", title: "Mañana", scheduledDate: asLogicalDate("2026-12-03") }),
      ],
      habits: [
        { habit: habit({ id: "h-resto", name: "Resto" }), inCurrentBlock: false },
        { habit: habit({ id: "h-bloque", name: "Bloque" }), inCurrentBlock: true },
      ],
      todayDate: TODAY,
    });

    expect(cards.map((entry) => entry.title)).toEqual(["Vencida", "Bloque", "Hoy", "Resto"]);
  });

  it("deja fuera los hábitos malos y las tareas de otros días", () => {
    const cards = buildDeck({
      tasks: [task({ id: "t", title: "Lejana", scheduledDate: asLogicalDate("2026-12-20") })],
      habits: [{ habit: habit({ id: "malo", name: "Fumar", polarity: "quit" }), inCurrentBlock: true }],
      todayDate: TODAY,
    });

    expect(cards).toEqual([]);
  });

  it("dentro de hoy ordena por hora y luego por prioridad", () => {
    const cards = buildDeck({
      tasks: [
        task({ id: "c", title: "Sin hora", scheduledDate: TODAY, priority: "low" }),
        task({ id: "b", title: "Tarde", scheduledDate: TODAY, startTime: "18:00" }),
        task({ id: "a", title: "Mañana temprano", scheduledDate: TODAY, startTime: "07:30" }),
      ],
      habits: [],
      todayDate: TODAY,
    });

    expect(cards.map((entry) => entry.title)).toEqual(["Mañana temprano", "Tarde", "Sin hora"]);
  });

  it("solo habilita el temporizador en hábitos de duración", () => {
    const cards = buildDeck({
      tasks: [],
      habits: [
        {
          habit: habit({
            id: "lectura",
            name: "Leer",
            versions: [
              {
                effectiveFrom: asLogicalDate("2026-01-01"),
                measure: { kind: "duration", targetMin: 20 },
                schedule: { type: "daily" },
                difficulty: 1,
              },
            ],
          }),
          inCurrentBlock: true,
        },
        { habit: habit({ id: "check", name: "Perros" }), inCurrentBlock: true },
      ],
      todayDate: TODAY,
    });

    expect(cards[0]).toMatchObject({ title: "Leer", canStart: true, timerMinutes: 20 });
    expect(cards[1]).toMatchObject({ title: "Perros", canStart: false, timerMinutes: null });
  });
});

describe("deckReducer", () => {
  it("cada gesto saca la tarjeta de arriba", () => {
    const state = initialDeck([card({ id: "a" }), card({ id: "b" })]);
    const next = deckReducer(state, { type: "swipe", direction: "right" });

    expect(next.cards.map((entry) => entry.id)).toEqual(["b"]);
    expect(next.history).toHaveLength(1);
    expect(next.history[0]?.direction).toBe("right");
  });

  it("saltar un hábito lo manda al final del mazo", () => {
    const state = initialDeck([
      card({ id: "habit:1", kind: "habit" }),
      card({ id: "task:2", kind: "task" }),
    ]);
    const next = deckReducer(state, { type: "swipe", direction: "down" });

    expect(next.cards.map((entry) => entry.id)).toEqual(["task:2", "habit:1"]);
    expect(resolvedCount(next)).toBe(0);
  });

  it("descartar una tarea la saca del mazo", () => {
    const state = initialDeck([card({ id: "task:1" })]);
    const next = deckReducer(state, { type: "swipe", direction: "down" });

    expect(isFinished(next)).toBe(true);
    expect(resolvedCount(next)).toBe(1);
  });

  it("no acepta ↑ en una tarjeta sin temporizador", () => {
    const state = initialDeck([card({ id: "habit:1", kind: "habit", canStart: false })]);
    expect(deckReducer(state, { type: "swipe", direction: "up" })).toBe(state);
  });

  it("deshacer devuelve la tarjeta a su sitio, también tras saltar", () => {
    const state = initialDeck([
      card({ id: "habit:1", kind: "habit" }),
      card({ id: "task:2" }),
      card({ id: "task:3" }),
    ]);

    const swiped = deckReducer(state, { type: "swipe", direction: "right" });
    const undone = deckReducer(swiped, { type: "undo" });
    expect(undone.cards.map((entry) => entry.id)).toEqual(["habit:1", "task:2", "task:3"]);
    expect(undone.history).toHaveLength(0);

    const skipped = deckReducer(state, { type: "swipe", direction: "down" });
    const back = deckReducer(skipped, { type: "undo" });
    expect(back.cards.map((entry) => entry.id)).toEqual(["habit:1", "task:2", "task:3"]);
  });

  it("deshacer sin historial no cambia nada, y el mazo se puede reiniciar", () => {
    const state = initialDeck([card()]);
    expect(deckReducer(state, { type: "undo" })).toBe(state);

    const reset = deckReducer(state, { type: "reset", cards: [] });
    expect(isFinished(reset)).toBe(true);
    expect(deckReducer(reset, { type: "swipe", direction: "right" })).toBe(reset);
  });

  it("muestra la de arriba y dos detrás", () => {
    const state = initialDeck([card({ id: "a" }), card({ id: "b" }), card({ id: "c" }), card({ id: "d" })]);
    expect(visibleCards(state).map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });
});

describe("etiquetas de los gestos", () => {
  it("dice lo que hace cada dirección en tareas y hábitos", () => {
    const taskCard = card({ kind: "task" });
    const habitCard = card({ kind: "habit", canStart: false });

    expect(describeDirection(taskCard, "right")).toBe("Completar");
    expect(describeDirection(taskCard, "left")).toBe("Mañana");
    expect(describeDirection(taskCard, "up")).toBe("Empezar");
    expect(describeDirection(taskCard, "down")).toBe("Descartar");

    expect(describeDirection(habitCard, "right")).toBe("Hecho");
    expect(describeDirection(habitCard, "left")).toBe("Hoy no");
    expect(describeDirection(habitCard, "up")).toBe("Temporizador");
    expect(describeDirection(habitCard, "down")).toBe("Saltar");

    expect(isDirectionEnabled(habitCard, "up")).toBe(false);
    expect(isDirectionEnabled(habitCard, "right")).toBe(true);
  });
});
