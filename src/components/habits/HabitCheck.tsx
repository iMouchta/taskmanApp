import { useRef, useState } from "react";

import { logsRepo } from "@/data/repos";
import { recloseWeekOf } from "@/data/weeklyClose";
import type { Habit } from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";
import { cn } from "@/lib/utils";

type Props = {
  habit: Habit;
  date: LogicalDate;
  today: LogicalDate;
  done: boolean;
  /** Se llama al mantener presionado: abre la hoja de valor y fecha. */
  onLongPress: () => void;
  className?: string;
};

const LONG_PRESS_MS = 450;

/**
 * Casilla de un hábito: toque = registrar o deshacer, mantener = hoja con
 * valor y fecha (SPEC §11.1). Cada gesto tiene su botón equivalente: el toque
 * registra y el botón "⋯" de la fila abre la misma hoja.
 */
export function HabitCheck({ habit, date, today, done, onLongPress, className }: Props) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const [busy, setBusy] = useState(false);

  const start = () => {
    longPressed.current = false;
    timer.current = setTimeout(() => {
      longPressed.current = true;
      navigator.vibrate?.(10);
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const toggle = async () => {
    if (longPressed.current || busy) return;
    setBusy(true);
    try {
      await logsRepo.toggle(habit, date, today);
      // Tocar un día de una semana ya cerrada recalcula su grant (SPEC §6.2).
      await recloseWeekOf({ date, today });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onClick={() => void toggle()}
      onContextMenu={(event) => event.preventDefault()}
      aria-pressed={done}
      aria-label={`${done ? "Desmarcar" : "Marcar"} ${habit.name}`}
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-lg border transition select-none",
        done
          ? "border-accent bg-accent/80 text-accent-foreground"
          : "border-white/15 text-transparent",
        className,
      )}
    >
      ✓
    </button>
  );
}
