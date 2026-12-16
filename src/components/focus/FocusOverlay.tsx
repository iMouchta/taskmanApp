import { Button } from "@/components/ui";
import { clearFocus, pauseFocus, resumeFocus } from "@/data/focusTimer";
import { useFocusTimer, useNow } from "@/data/hooks";
import { logsRepo, tasksRepo } from "@/data/repos";
import { formatRemaining, snapshot } from "@/domain/timer";
import type { LogicalDate } from "@/domain/time";
import { useEffect, useRef, useState } from "react";

type Props = { today: LogicalDate };

/**
 * Temporizador de enfoque (SPEC §11.8). Sobrevive a que se cierre la app porque
 * el estado está en IndexedDB: al volver se recalcula desde los instantes.
 */
export function FocusOverlay({ today }: Props) {
  const timer = useFocusTimer();
  const now = useNow(1000);
  const [asking, setAsking] = useState(false);
  const buzzed = useRef(false);

  const state = timer ? snapshot(timer, now) : null;
  const finished = state?.finished ?? false;

  useEffect(() => {
    if (!finished || buzzed.current) return;
    buzzed.current = true;
    navigator.vibrate?.([30, 60, 30]);
    setAsking(true);
  }, [finished]);

  if (!timer || !state) return null;

  const finish = async (register: boolean) => {
    if (register) {
      if (timer.target.kind === "habit") {
        await logsRepo.add(
          { habitId: timer.target.habitId, date: today, value: state.workedMin },
          today,
        );
      } else {
        await tasksRepo.complete(timer.target.taskId);
      }
    }
    buzzed.current = false;
    setAsking(false);
    await clearFocus();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 px-5 pb-[env(safe-area-inset-bottom)]">
      <div className="pointer-events-auto mx-auto max-w-md rounded-lg border border-accent/30 bg-card/95 p-4 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
              {finished ? "Tiempo cumplido" : state.running ? "Enfoque" : "En pausa"}
            </p>
            <p className="truncate text-sm text-foreground/90">{timer.title}</p>
          </div>
          <p
            className={`font-display text-3xl tracking-[0.04em] tabular-nums ${
              finished ? "text-accent" : "text-foreground"
            }`}
          >
            {formatRemaining(state.remainingMs)}
          </p>
        </div>

        <div
          className="mt-3 h-1 overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.progress * 100)}
          aria-label="Progreso del temporizador"
        >
          <div
            className="h-full bg-accent motion-safe:transition-[width]"
            style={{ width: `${state.progress * 100}%` }}
          />
        </div>

        {asking ? (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-xs text-foreground/85">
              {timer.target.kind === "habit"
                ? `¿Anoto ${state.workedMin} min?`
                : "¿Completaste la tarea?"}
            </p>
            <div className="flex gap-2">
              <Button size="block" variant="ghost" onClick={() => void finish(false)}>
                Ahora no
              </Button>
              <Button size="block" variant="accent" onClick={() => void finish(true)}>
                Sí
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex gap-2">
            <Button
              size="block"
              variant="outline"
              onClick={() => void (state.running ? pauseFocus() : resumeFocus())}
            >
              {state.running ? "Pausar" : "Reanudar"}
            </Button>
            <Button size="block" variant="ghost" onClick={() => void finish(state.workedMin > 0)}>
              Terminar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
