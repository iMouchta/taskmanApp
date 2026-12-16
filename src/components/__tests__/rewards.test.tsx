import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WeekCloseSheet } from "@/components/rewards/WeekCloseSheet";
import type { WeeklyCloseSummary } from "@/data/weeklyClose";

const SUMMARY: WeeklyCloseSummary[] = [
  {
    weekId: "2026-W49",
    weekPercent: 86,
    grants: [
      {
        rewardId: "rew-1",
        rewardName: "Cigarrillo",
        unitLabel: "cigarrillo",
        units: 1,
        lost: 0,
        balance: 3,
      },
    ],
  },
];

describe("WeekCloseSheet (SPEC §6.2)", () => {
  it("resume la semana cerrada y se cierra al aceptar", () => {
    const onDismiss = vi.fn();
    render(<WeekCloseSheet summary={SUMMARY} onDismiss={onDismiss} />);

    expect(screen.getByText("Cierre de semana")).toBeInTheDocument();
    expect(screen.getByText("86 %")).toBeInTheDocument();
    expect(screen.getByText("+1 cigarrillo")).toBeInTheDocument();
    expect(screen.getByText(/reserva 3/u)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("avisa de lo que se perdió por tener la reserva llena", () => {
    render(
      <WeekCloseSheet
        summary={[
          {
            ...SUMMARY[0]!,
            grants: [{ ...SUMMARY[0]!.grants[0]!, units: 2, lost: 1, balance: 6 }],
          },
        ]}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByText(/se perdió 1 cigarrillo/u)).toBeInTheDocument();
  });

  it("sin nada que contar no se muestra", () => {
    const { container } = render(<WeekCloseSheet summary={[]} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
