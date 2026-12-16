import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HabitCheck } from "@/components/habits/HabitCheck";
import { RestDaySheet } from "@/components/habits/RestDaySheet";
import { SortableList } from "@/components/ui";
import { closeDatabase, freshDatabase } from "@/data/__tests__/helpers";
import type { FluxDatabase } from "@/data/db";
import { habitsRepo, logsRepo, restDaysRepo } from "@/data/repos";
import type { Habit } from "@/domain/schemas";
import { asLogicalDate } from "@/domain/time";

const TODAY = asLogicalDate("2026-12-02");

let database: FluxDatabase;
let habit: Habit;

beforeEach(async () => {
  database = freshDatabase();
  habit = await habitsRepo.add({
    name: "Leer",
    emoji: "✦",
    polarity: "build",
    schedule: { type: "daily" },
    measure: { kind: "check" },
    difficulty: 1,
    effectiveFrom: asLogicalDate("2026-11-01"),
    routineId: null,
    tone: "cyan",
  });
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("HabitCheck (SPEC §11.1)", () => {
  it("un toque registra el hábito y otro lo deshace (SPEC §13.1)", async () => {
    const onLongPress = vi.fn();
    const { rerender } = render(
      <HabitCheck
        habit={habit}
        date={TODAY}
        today={TODAY}
        done={false}
        onLongPress={onLongPress}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Marcar Leer" }));
    await waitFor(async () => {
      expect(await database.habit_logs.count()).toBe(1);
    });

    rerender(
      <HabitCheck habit={habit} date={TODAY} today={TODAY} done onLongPress={onLongPress} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Desmarcar Leer" }));
    await waitFor(async () => {
      const logs = await database.habit_logs.toArray();
      expect(logs.every((log) => log.deletedAt !== null)).toBe(true);
    });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("mantener presionado abre la hoja y no registra nada", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onLongPress = vi.fn();
    render(
      <HabitCheck
        habit={habit}
        date={TODAY}
        today={TODAY}
        done={false}
        onLongPress={onLongPress}
      />,
    );

    const cell = screen.getByRole("button", { name: "Marcar Leer" });
    fireEvent.pointerDown(cell);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onLongPress).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(cell);
    fireEvent.click(cell);
    vi.useRealTimers();
    expect(await database.habit_logs.count()).toBe(0);
  });

  it("no deja registrar un día futuro (SPEC §3.2)", async () => {
    await expect(
      logsRepo.add({ habitId: habit.id, date: asLogicalDate("2026-12-03"), value: 1 }, TODAY),
    ).rejects.toBeInstanceOf(logsRepo.FutureDateError);
  });
});

describe("RestDaySheet (SPEC §4.2)", () => {
  it("muestra el cupo restante del mes y marca el día", async () => {
    const onOpenChange = vi.fn();
    render(
      <RestDaySheet today={TODAY} quotaPerMonth={2} open onOpenChange={onOpenChange} />,
    );

    expect(await screen.findByText(/Te quedan/u)).toHaveTextContent("Te quedan 2 de 2 este mes");

    fireEvent.click(screen.getByRole("button", { name: "Marcar" }));
    await waitFor(async () => {
      expect(await database.rest_days.count()).toBe(1);
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("avisa cuando el cupo del mes ya se agotó", async () => {
    await restDaysRepo.mark(asLogicalDate("2026-12-01"), 1);

    render(
      <RestDaySheet today={TODAY} quotaPerMonth={1} open onOpenChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Te quedan/u)).toHaveTextContent("Te quedan 0 de 1");
    });
    fireEvent.click(screen.getByRole("button", { name: "Marcar" }));

    expect(
      await screen.findByText(/Ya usaste los 1 días de descanso de diciembre/u),
    ).toBeInTheDocument();
    expect(await database.rest_days.count()).toBe(1);
  });
});

describe("SortableList (CLAUDE.md: todo gesto tiene botón)", () => {
  const items = [
    { id: "a", name: "Uno" },
    { id: "b", name: "Dos" },
    { id: "c", name: "Tres" },
  ];

  function renderList(onReorder: (ids: string[]) => void) {
    return render(
      <SortableList
        items={items}
        getKey={(item) => item.id}
        getLabel={(item) => item.name}
        onReorder={onReorder}
        renderItem={(item) => <span>{item.name}</span>}
      />,
    );
  }

  it("los botones de subir y bajar reordenan, y los extremos están desactivados", () => {
    const onReorder = vi.fn();
    renderList(onReorder);

    expect(screen.getByRole("button", { name: "Subir Uno" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar Tres" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Bajar Uno" }));
    expect(onReorder).toHaveBeenLastCalledWith(["b", "a", "c"]);

    fireEvent.click(screen.getByRole("button", { name: "Subir Tres" }));
    expect(onReorder).toHaveBeenLastCalledWith(["a", "c", "b"]);
  });

  it("arrastrar el asa mueve el elemento a la posición soltada", () => {
    const onReorder = vi.fn();
    renderList(onReorder);

    const handle = screen.getByRole("button", { name: "Arrastrar Uno" });
    handle.setPointerCapture = () => {};
    fireEvent.pointerDown(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { pointerId: 1, movementY: 120 });
    fireEvent.pointerUp(handle, { pointerId: 1 });

    expect(onReorder).toHaveBeenCalledWith(["b", "c", "a"]);
  });
});
