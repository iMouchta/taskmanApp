import { useState } from "react";
import { Link } from "@tanstack/react-router";

import type { HabitDayState } from "@/data/hooks";
import type { LogicalDate } from "@/domain/time";

import { HabitCheck } from "./HabitCheck";
import { HabitLogSheet } from "./HabitLogSheet";

type Props = {
  state: HabitDayState;
  date: LogicalDate;
  today: LogicalDate;
};

/** Fila de un hábito bueno en Hoy: casilla, nombre, progreso y atajo a su hoja. */
export function HabitDayRow({ state, date, today }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { habit } = state;
  const done = state.credit >= 1;

  const progress =
    state.value > 0 && !done
      ? `${state.value}`
      : state.perWeek && !done
        ? `${state.perWeek.done}/${state.perWeek.target}`
        : null;

  return (
    <li className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
      <HabitCheck
        habit={habit}
        date={date}
        today={today}
        done={done}
        onLongPress={() => setSheetOpen(true)}
      />

      <Link
        to="/habitos/$id"
        params={{ id: habit.id }}
        className="min-w-0 flex-1 break-words text-sm text-foreground/90"
      >
        <span className="mr-2 text-foreground/55" aria-hidden="true">
          {habit.emoji}
        </span>
        <span className={done ? "text-foreground/55 line-through" : ""}>{habit.name}</span>
      </Link>

      {progress && (
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground tabular-nums">
          {progress}
        </span>
      )}

      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        aria-label={`Registrar ${habit.name} con valor y fecha`}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/50"
      >
        <span aria-hidden="true">⋯</span>
      </button>

      {sheetOpen && (
        <HabitLogSheet
          habit={habit}
          date={date}
          today={today}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
        />
      )}
    </li>
  );
}
