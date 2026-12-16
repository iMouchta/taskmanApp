import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Heatmap } from "@/components/heatmap/Heatmap";
import type { DayScore } from "@/domain/scoring";
import { asLogicalDate, type LogicalDate } from "@/domain/time";

const d = asLogicalDate;

function score(date: LogicalDate, overrides: Partial<DayScore> = {}): DayScore {
  return {
    date,
    percent: 100,
    points: 10,
    expected: 10,
    level: 4,
    isRest: false,
    hasUncoveredFall: false,
    ...overrides,
  };
}

describe("Heatmap (SPEC §11.2)", () => {
  it("dibuja un cuadro por día, con el lunes arriba", () => {
    // 2026-11-30 es lunes.
    const days = [
      score(d("2026-11-30")),
      score(d("2026-12-01"), { percent: 40, level: 1 }),
      score(d("2026-12-02"), { percent: 0, level: 0, points: 0 }),
    ];
    render(<Heatmap days={days} selected={null} onSelect={vi.fn()} />);

    const cells = screen.getAllByRole("button");
    expect(cells).toHaveLength(3);
    expect(cells[0]).toHaveAttribute("aria-label", "lunes, 30 de noviembre: 100 %");
  });

  it("un día sin hábitos activos queda vacío, no en 0 % (SPEC §13.7)", () => {
    const days = [score(d("2026-12-02"), { percent: null, level: null, expected: 0, points: 0 })];
    render(<Heatmap days={days} selected={null} onSelect={vi.fn()} />);

    const cell = screen.getByRole("button");
    expect(cell).toHaveAttribute(
      "aria-label",
      "miércoles, 2 de diciembre: sin hábitos activos",
    );
    expect(cell.className).toContain("bg-transparent");
    expect(cell.className).not.toContain("bg-heat-0");
  });

  it("marca el descanso y la caída no cubierta", () => {
    const days = [
      score(d("2026-12-01"), { isRest: true, percent: null, level: null }),
      score(d("2026-12-02"), { hasUncoveredFall: true, percent: 30, level: 1 }),
    ];
    render(<Heatmap days={days} selected={null} onSelect={vi.fn()} />);

    const [rest, fall] = screen.getAllByRole("button");
    expect(rest!.className).toContain("ring-white/30");
    expect(rest).toHaveAttribute("aria-label", expect.stringContaining("día de descanso"));
    expect(fall!.className).toContain("outline-destructive/70");
    expect(fall).toHaveAttribute("aria-label", expect.stringContaining("con una caída"));
  });

  it("al tocar un día lo selecciona y al repetir lo deselecciona", () => {
    const onSelect = vi.fn();
    const days = [score(d("2026-12-02"))];

    const { rerender } = render(<Heatmap days={days} selected={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("2026-12-02");

    rerender(<Heatmap days={days} selected={d("2026-12-02")} onSelect={onSelect} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button"));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("se desplaza hasta hoy al montar", () => {
    const days = Array.from({ length: 40 }, (_, index) =>
      score(asLogicalDate(`2026-11-${String((index % 28) + 1).padStart(2, "0")}`)),
    );
    const { container } = render(<Heatmap days={days} selected={null} onSelect={vi.fn()} />);
    const scroller = container.querySelector(".no-scrollbar") as HTMLElement;
    // En jsdom scrollWidth es 0, pero el efecto debe haber escrito scrollLeft.
    expect(scroller.scrollLeft).toBe(scroller.scrollWidth);
  });

  it("sin días no se rompe", () => {
    render(<Heatmap days={[]} selected={null} onSelect={vi.fn()} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
