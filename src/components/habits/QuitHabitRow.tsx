import { useState } from "react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui";
import { useQuitMetrics } from "@/data/hooks";
import type { Habit } from "@/domain/schemas";
import type { LogicalDate, TimeSettings } from "@/domain/time";

import { FallSheet } from "./FallSheet";

type Props = {
  habit: Habit;
  today: LogicalDate;
  settings: TimeSettings;
  /** Unidades registradas hoy, cubiertas o no. */
  unitsToday: number;
};

/** Fila compacta de un hábito malo: días limpios y botón para registrar caída. */
export function QuitHabitRow({ habit, today, settings, unitsToday }: Props) {
  const [open, setOpen] = useState(false);
  const metrics = useQuitMetrics(habit.id, today, settings);

  return (
    <li className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
      <Link to="/habitos/$id" params={{ id: habit.id }} className="min-w-0 flex-1">
        <p className="truncate text-sm text-foreground/90">
          <span className="mr-2 text-foreground/55" aria-hidden="true">
            {habit.emoji}
          </span>
          {habit.name}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {unitsToday > 0
            ? `${unitsToday} hoy`
            : `${metrics?.cleanDays ?? 0} días limpios`}
        </p>
      </Link>

      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Registrar caída
      </Button>

      {open && <FallSheet habit={habit} today={today} open={open} onOpenChange={setOpen} />}
    </li>
  );
}
