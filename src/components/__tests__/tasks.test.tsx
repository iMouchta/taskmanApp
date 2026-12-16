import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QuickAdd } from "@/components/tasks/QuickAdd";
import { TaskRow } from "@/components/tasks/TaskRow";
import { closeDatabase, freshDatabase } from "@/data/__tests__/helpers";
import type { FluxDatabase } from "@/data/db";
import { categoriesRepo, tasksRepo } from "@/data/repos";
import type { Category, Task } from "@/domain/schemas";
import { asLogicalDate } from "@/domain/time";

const TODAY = asLogicalDate("2026-12-02");

let database: FluxDatabase;
let category: Category;

beforeEach(async () => {
  database = freshDatabase();
  category = await categoriesRepo.add({ name: "Salud", emoji: "✚", tone: "cyan" });
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("QuickAdd (SPEC §8.2)", () => {
  it("muestra los tokens reconocidos como chips y guarda la tarea", async () => {
    render(
      <QuickAdd today={TODAY} categories={[category]} habits={[]} onSuggestHabit={vi.fn()} />,
    );

    const input = screen.getByRole("textbox", { name: "Nueva tarea" });
    fireEvent.change(input, { target: { value: "Llamar al dentista mañana !vie 30m !! #sal" } });

    expect(screen.getByText(/para\s+mañana/u)).toBeInTheDocument();
    expect(screen.getByText(/plazo/u)).toBeInTheDocument();
    expect(screen.getByText(/dura\s+30 min/u)).toBeInTheDocument();
    expect(screen.getByText("prioridad media")).toBeInTheDocument();
    expect(screen.getByText(/categoría\s+Salud/u)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));

    await waitFor(async () => {
      const tasks = await tasksRepo.list();
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({
        title: "Llamar al dentista",
        scheduledDate: "2026-12-03",
        dueDate: "2026-12-04",
        priority: "medium",
        estimateMin: 30,
        categoryId: category.id,
      });
    });
  });

  it("propone crear un hábito cuando el título se repite", async () => {
    const onSuggestHabit = vi.fn();
    render(
      <QuickAdd
        today={TODAY}
        categories={[]}
        habits={[]}
        onSuggestHabit={onSuggestHabit}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Nueva tarea" }), {
      target: { value: "Estirar todos los días" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));

    await waitFor(() => {
      expect(onSuggestHabit).toHaveBeenCalledWith("Estirar todos los días");
    });
  });
});

describe("TaskRow (SPEC §8.2 y §11.7: mismos umbrales)", () => {
  async function createTask(overrides: Partial<Task> = {}): Promise<Task> {
    return tasksRepo.add({
      title: "Limpiar la cocina",
      scheduledDate: TODAY,
      ...overrides,
    });
  }

  function swipe(element: HTMLElement, distance: number) {
    element.setPointerCapture = () => {};
    fireEvent.pointerDown(element, { pointerId: 1, clientX: 0, timeStamp: 0 });
    fireEvent.pointerMove(element, { pointerId: 1, clientX: distance });
    fireEvent.pointerUp(element, { pointerId: 1, clientX: distance, timeStamp: 100 });
  }

  it("deslizar a la derecha completa la tarea", async () => {
    const task = await createTask();
    const { container } = render(
      <ul>
        <TaskRow task={task} today={TODAY} nowTime="11:00" category={null} onOpen={vi.fn()} />
      </ul>,
    );

    swipe(container.querySelector(".bg-card") as HTMLElement, 200);

    await waitFor(async () => {
      expect((await tasksRepo.find(task.id))?.status).toBe("completed");
    });
  });

  it("deslizar a la izquierda la deja para mañana", async () => {
    const task = await createTask();
    const { container } = render(
      <ul>
        <TaskRow task={task} today={TODAY} nowTime="11:00" category={null} onOpen={vi.fn()} />
      </ul>,
    );

    swipe(container.querySelector(".bg-card") as HTMLElement, -200);

    await waitFor(async () => {
      expect((await tasksRepo.find(task.id))?.scheduledDate).toBe("2026-12-03");
    });
  });

  it("un gesto corto no hace nada y el toque abre el detalle", async () => {
    const task = await createTask();
    const onOpen = vi.fn();
    const { container } = render(
      <ul>
        <TaskRow task={task} today={TODAY} nowTime="11:00" category={null} onOpen={onOpen} />
      </ul>,
    );

    swipe(container.querySelector(".bg-card") as HTMLElement, 10);
    expect((await tasksRepo.find(task.id))?.status).toBe("pending");

    fireEvent.click(screen.getByText("Limpiar la cocina"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("marca las vencidas", async () => {
    const task = await createTask({ dueDate: asLogicalDate("2026-12-01") });
    render(
      <ul>
        <TaskRow task={task} today={TODAY} nowTime="11:00" category={category} onOpen={vi.fn()} />
      </ul>,
    );

    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getByText("Salud")).toBeInTheDocument();
  });
});
