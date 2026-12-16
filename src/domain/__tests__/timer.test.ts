import { describe, expect, it } from "vitest";

import {
  formatRemaining,
  pauseTimer,
  resumeTimer,
  snapshot,
  startTimer,
  type FocusTimer,
} from "../timer";

const T0 = Date.UTC(2026, 11, 2, 15, 0, 0);
const MIN = 60_000;

function timer(overrides: Partial<FocusTimer> = {}): FocusTimer {
  return {
    ...startTimer({ target: { kind: "task", taskId: "t1" }, durationMin: 25, title: "Leer", now: T0 }),
    ...overrides,
  };
}

describe("temporizador de enfoque (SPEC §11.8)", () => {
  it("cuenta hacia atrás desde la duración", () => {
    const state = timer();
    const after10 = snapshot(state, T0 + 10 * MIN);

    expect(after10.remainingMs).toBe(15 * MIN);
    expect(after10.workedMin).toBe(10);
    expect(after10.running).toBe(true);
    expect(after10.finished).toBe(false);
    expect(after10.progress).toBeCloseTo(0.4);
  });

  it("al llegar a cero queda terminado y no sigue contando", () => {
    const state = timer({ durationMin: 5 });
    const late = snapshot(state, T0 + 9 * MIN);

    expect(late.remainingMs).toBe(0);
    expect(late.finished).toBe(true);
    expect(late.running).toBe(false);
    // Los minutos trabajados sí reflejan el tiempo real transcurrido.
    expect(late.workedMin).toBe(9);
  });

  it("pausar congela el tiempo y reanudar lo continúa", () => {
    const paused = pauseTimer(timer(), T0 + 4 * MIN);
    expect(snapshot(paused, T0 + 30 * MIN).elapsedMs).toBe(4 * MIN);
    expect(snapshot(paused, T0 + 30 * MIN).running).toBe(false);

    const resumed = resumeTimer(paused, T0 + 30 * MIN);
    expect(snapshot(resumed, T0 + 31 * MIN).workedMin).toBe(5);
    expect(snapshot(resumed, T0 + 31 * MIN).running).toBe(true);
  });

  it("pausar dos veces o reanudar sin pausa no cambia nada", () => {
    const paused = pauseTimer(timer(), T0 + MIN);
    expect(pauseTimer(paused, T0 + 5 * MIN)).toBe(paused);
    const running = timer();
    expect(resumeTimer(running, T0 + MIN)).toBe(running);
  });

  it("cuenta como un minuto cualquier arranque muy corto", () => {
    expect(snapshot(timer(), T0 + 5_000).workedMin).toBe(1);
    expect(snapshot(timer(), T0).workedMin).toBe(0);
  });

  it("sobrevive a que la app se cierre: el cálculo solo depende de los instantes", () => {
    // Mismo estado persistido, leído una hora después.
    const persisted = timer({ durationMin: 90 });
    const reopened = snapshot(persisted, T0 + 60 * MIN);

    expect(reopened.workedMin).toBe(60);
    expect(reopened.remainingMs).toBe(30 * MIN);
  });

  it("formatea la cuenta regresiva en mm:ss", () => {
    expect(formatRemaining(25 * MIN)).toBe("25:00");
    expect(formatRemaining(61_000)).toBe("01:01");
    expect(formatRemaining(0)).toBe("00:00");
  });
});
