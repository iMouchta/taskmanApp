import { useState } from "react";

import { Button, Sheet, Stepper } from "@/components/ui";
import { logsRepo } from "@/data/repos";
import { recloseWeekOf } from "@/data/weeklyClose";
import { versionAt } from "@/domain/habits";
import type { Habit } from "@/domain/schemas";
import { addDays, formatLongDate, type LogicalDate } from "@/domain/time";

type Props = {
  habit: Habit;
  date: LogicalDate;
  today: LogicalDate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Registro con valor y fecha (SPEC §11.1: mantener presionado).
 * Permite días pasados; nunca futuros (SPEC §3.2).
 */
export function HabitLogSheet({ habit, date, today, open, onOpenChange }: Props) {
  const [day, setDay] = useState<LogicalDate>(date);
  const version = versionAt(habit, day);
  const measure = version?.measure ?? { kind: "check" as const };

  const defaultValue =
    measure.kind === "duration" ? measure.targetMin : measure.kind === "count" ? measure.target : 1;
  const [value, setValue] = useState(Math.max(1, defaultValue));
  const [error, setError] = useState<string | null>(null);

  const unit =
    measure.kind === "duration" ? "min" : measure.kind === "count" ? measure.unit : "vez";

  const save = async () => {
    try {
      await logsRepo.add({ habitId: habit.id, date: day, value }, today);
      await recloseWeekOf({ date: day, today });
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof logsRepo.FutureDateError
          ? "No se pueden registrar días futuros."
          : "No se pudo guardar el registro.",
      );
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={habit.name}
      description="Anota cuánto hiciste y en qué día."
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="block" variant="accent" onClick={() => void save()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {measure.kind !== "check" && (
          <div>
            <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
              Cantidad
            </p>
            <Stepper
              value={value}
              onChange={setValue}
              min={1}
              max={measure.kind === "duration" ? 600 : 999}
              step={measure.kind === "duration" ? 5 : 1}
              unit={unit}
              label={habit.name}
            />
            <p className="mt-2 text-[11px] text-muted-foreground">
              Meta: {measure.kind === "duration" ? `${measure.targetMin} min` : `${measure.target} ${measure.unit}`}.
              Varios registros del mismo día se suman.
            </p>
          </div>
        )}

        <DayPicker day={day} today={today} onChange={setDay} />

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}

/** Elegir el día: hoy, ayer, anteayer o cualquiera anterior. */
export function DayPicker({
  day,
  today,
  onChange,
}: {
  day: LogicalDate;
  today: LogicalDate;
  onChange: (date: LogicalDate) => void;
}) {
  const options: Array<{ date: LogicalDate; label: string }> = [
    { date: today, label: "Hoy" },
    { date: addDays(today, -1), label: "Ayer" },
    { date: addDays(today, -2), label: "Anteayer" },
  ];

  return (
    <div>
      <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">Día</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.date}
            type="button"
            onClick={() => onChange(option.date)}
            className={`min-h-11 rounded-lg border px-3 text-xs transition ${
              day === option.date
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/75"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="shrink-0">Otro día</span>
        <input
          type="date"
          value={day}
          max={today}
          onChange={(event) => {
            const next = event.target.value;
            if (next) onChange(next as LogicalDate);
          }}
          className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-xs text-foreground"
        />
      </label>
      <p className="mt-2 text-[11px] text-muted-foreground first-letter:uppercase">
        {formatLongDate(day)}
      </p>
    </div>
  );
}
