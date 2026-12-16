import { useMemo, useState } from "react";

import type { DayScore } from "@/domain/scoring";
import { formatLongDate, isoWeekday, type LogicalDate } from "@/domain/time";

type Props = {
  /** Puntajes por día lógico, en orden ascendente (SPEC §5.1). */
  days: DayScore[];
  /** Texto del encabezado del día seleccionado ("todos los hábitos", "Leer"…). */
  label?: string;
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DOW = ["L", "M", "X", "J", "V", "S", "D"];

const HEAT_BG = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"] as const;

function monthOf(date: LogicalDate): number {
  return Number(date.slice(5, 7)) - 1;
}

function dayOf(date: LogicalDate): number {
  return Number(date.slice(8, 10));
}

/** Columnas de 7 días (lunes arriba), como el heatmap de contribuciones. */
function toWeeks(days: DayScore[]): Array<Array<DayScore | null>> {
  if (days.length === 0) return [];
  const weeks: Array<Array<DayScore | null>> = [];
  let current: Array<DayScore | null> = Array.from(
    { length: isoWeekday(days[0]!.date) - 1 },
    () => null,
  );

  for (const day of days) {
    current.push(day);
    if (current.length === 7) {
      weeks.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    while (current.length < 7) current.push(null);
    weeks.push(current);
  }
  return weeks;
}

export function HabitHeatmap({ days, label }: Props) {
  const [selected, setSelected] = useState<DayScore | null>(null);
  const weeks = useMemo(() => toWeeks(days), [days]);

  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-1 overflow-x-auto px-1 no-scrollbar">
        <div className="inline-flex gap-[3px]">
          <div className="mr-1 flex flex-col gap-[3px] pt-[14px]">
            {DOW.map((letter, index) => (
              <span
                key={letter}
                className="h-[11px] text-[8px] leading-[11px] text-muted-foreground"
                aria-hidden={index % 2 === 1}
              >
                {index % 2 === 0 ? letter : ""}
              </span>
            ))}
          </div>

          {weeks.map((week, weekIndex) => {
            const first = week.find((day): day is DayScore => day !== null);
            const previous = weeks[weekIndex - 1]?.find((day): day is DayScore => day !== null);
            const showMonth =
              first !== undefined &&
              (previous === undefined || monthOf(previous.date) !== monthOf(first.date));

            return (
              <div key={first?.date ?? `week-${weekIndex}`} className="flex flex-col gap-[3px]">
                <span className="h-[11px] text-[8px] leading-[11px] text-muted-foreground">
                  {showMonth && first ? MONTHS[monthOf(first.date)] : ""}
                </span>
                {week.map((day, dayIndex) => {
                  if (!day) {
                    return <span key={`empty-${weekIndex}-${dayIndex}`} className="size-[11px]" />;
                  }
                  const level = day.level ?? 0;
                  const isSelected = selected?.date === day.date;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelected(isSelected ? null : day)}
                      aria-label={`${formatLongDate(day.date)}: ${
                        day.percent === null ? "sin datos" : `${Math.round(day.percent)} %`
                      }`}
                      className={`size-[11px] rounded-[2px] transition ${HEAT_BG[level]} ${
                        day.isRest ? "ring-1 ring-white/25" : ""
                      } ${isSelected ? "outline outline-1 outline-accent" : ""}`}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
        <span>{label ?? ""}</span>
        <span className="flex items-center gap-1">
          menos
          {HEAT_BG.map((background) => (
            <span key={background} className={`size-[9px] rounded-[2px] ${background}`} />
          ))}
          más
        </span>
      </div>

      {selected && (
        <div className="rounded-md border border-white/8 bg-white/[0.02] p-3">
          <p className="text-xs text-foreground/90 first-letter:uppercase">
            {formatLongDate(selected.date)}
            {selected.isRest ? " · descanso" : ""}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {selected.percent === null
              ? "Sin hábitos activos ese día."
              : `${Math.round(selected.percent)} % · ${selected.points} de ${selected.expected} puntos`}
            {selected.hasUncoveredFall ? " · hubo una caída" : ""}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
            día {dayOf(selected.date)}
          </p>
        </div>
      )}
    </div>
  );
}
