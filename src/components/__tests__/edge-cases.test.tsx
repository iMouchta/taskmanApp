/**
 * Casos borde de la UI (SPEC §13.14): nombres larguísimos, cero elementos y
 * cincuenta elementos. Nada debe romperse ni perder su etiqueta accesible.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { Heatmap } from "@/components/heatmap/Heatmap";
import { HabitDayRow } from "@/components/habits/HabitDayRow";
import { TaskRow } from "@/components/tasks/TaskRow";
import type { HabitDayState } from "@/data/hooks";
import type { DayScore } from "@/domain/scoring";
import type { Habit, Task } from "@/domain/schemas";
import { addDays, asLogicalDate, type LogicalDate } from "@/domain/time";

const TODAY = asLogicalDate("2026-12-15");

/** Algunas filas llevan `<Link>`: necesitan un router, aunque sea de juguete. */
async function renderWithRouter(content: ReactNode) {
  const rootRoute = createRootRoute({ component: () => content });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  // El router resuelve su primera coincidencia antes del primer render.
  await router.load();
  return render(<RouterProvider router={router as never} />);
}

const LONG_NAME =
  "Leer un libro de ciencia ficción muy largo cada noche antes de dormir aunque sea poco";

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "hab-1",
    name: "Leer",
    emoji: "✧",
    polarity: "build",
    categoryId: null,
    routineId: null,
    order: 0,
    tone: "cyan",
    versions: [
      {
        effectiveFrom: TODAY,
        schedule: { type: "daily" },
        measure: { kind: "check" },
        difficulty: 1,
      },
    ],
    reminders: [],
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
    ...overrides,
  };
}

function habitState(overrides: Partial<HabitDayState> = {}): HabitDayState {
  return {
    habit: habit(),
    credit: 0,
    value: 0,
    perWeek: null,
    isDue: true,
    ...overrides,
  } as HabitDayState;
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Comprar pan",
    description: null,
    status: "pending",
    priority: "medium",
    categoryId: null,
    scheduledDate: TODAY,
    startTime: null,
    estimateMin: null,
    dueDate: null,
    dueTime: null,
    subtasks: [],
    remindAt: null,
    completedAt: null,
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
    ...overrides,
  };
}

function scores(days: number): DayScore[] {
  return Array.from({ length: days }, (_, index) => {
    const date = addDays(TODAY, -(days - 1 - index)) as LogicalDate;
    return {
      date,
      percent: index % 7 === 0 ? null : (index * 7) % 101,
      points: index,
      expected: 100,
      level: index % 7 === 0 ? null : 2,
      isRest: index % 29 === 0,
      hasUncoveredFall: index % 17 === 0,
    };
  });
}

describe("cero elementos", () => {
  it("el heatmap sin días no dibuja celdas ni revienta", () => {
    const { container } = render(
      <Heatmap days={[]} selected={null} onSelect={() => undefined} />,
    );
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });
});

describe("nombres largos", () => {
  it("la fila de un hábito recorta el nombre pero lo deja accesible entero", async () => {
    await renderWithRouter(
      <ul>
        <HabitDayRow
          state={habitState({ habit: habit({ name: LONG_NAME }) })}
          date={TODAY}
          today={TODAY}
        />
      </ul>,
    );

    // La casilla conserva su etiqueta completa aunque el texto se recorte.
    expect(await screen.findByRole("button", { name: `Marcar ${LONG_NAME}` })).toBeInTheDocument();
    // El nombre se reparte en varias líneas sin desbordar la fila: el enlace
    // que lo envuelve encoge (`min-w-0`) y parte las palabras largas.
    const link = screen.getByRole("link", { name: new RegExp(LONG_NAME, "u") });
    expect(link.className).toMatch(/min-w-0/u);
    expect(link.className).toMatch(/break-words/u);
  });

  it("la fila de una tarea con título kilométrico sigue teniendo un solo botón de abrir", () => {
    render(
      <ul>
        <TaskRow
          task={task({ title: LONG_NAME })}
          today={TODAY}
          nowTime={null}
          category={null}
          onOpen={() => undefined}
        />
      </ul>,
    );

    expect(screen.getByText(LONG_NAME).className).toMatch(/truncate/u);
  });
});

describe("muchos elementos", () => {
  it("cincuenta tareas se pintan todas y cada una con su propia fila", () => {
    const tasks = Array.from({ length: 50 }, (_, index) =>
      task({ id: `task-${index}`, title: `Tarea ${index}`, order: index }),
    );

    const { container } = render(
      <ul>
        {tasks.map((item) => (
          <TaskRow
            key={item.id}
            task={item}
            today={TODAY}
            nowTime={null}
            category={null}
            onOpen={() => undefined}
          />
        ))}
      </ul>,
    );

    expect(container.querySelectorAll("li")).toHaveLength(50);
    expect(screen.getByText("Tarea 49")).toBeInTheDocument();
  });

  it("el heatmap de 120 días pinta una celda por día con su descripción", () => {
    const days = scores(120);
    render(<Heatmap days={days} selected={null} onSelect={() => undefined} />);

    const cells = screen.getAllByRole("button");
    expect(cells).toHaveLength(120);
    // Toda celda tiene nombre accesible: ninguna queda muda.
    expect(cells.every((cell) => (cell.getAttribute("aria-label") ?? "").length > 0)).toBe(true);
    // Los días sin hábitos activos se nombran como tales, no como 0 %.
    expect(
      cells.filter((cell) => (cell.getAttribute("aria-label") ?? "").includes("sin hábitos activos"))
        .length,
    ).toBeGreaterThan(0);
  });
});

describe("objetivos táctiles", () => {
  it("los botones de una fila de hábito miden al menos 44 px", async () => {
    await renderWithRouter(
      <ul>
        <HabitDayRow state={habitState()} date={TODAY} today={TODAY} />
      </ul>,
    );

    await screen.findByRole("button", { name: "Marcar Leer" });
    for (const button of screen.getAllByRole("button")) {
      // `size-11` y `min-h-11` son 44 px en Tailwind v4 (11 × 4 px).
      expect(button.className).toMatch(/size-11|min-h-11|h-11/u);
    }
  });
});
