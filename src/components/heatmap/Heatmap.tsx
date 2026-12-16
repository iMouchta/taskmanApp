import { useEffect, useMemo, useRef } from "react";

import type { DayScore, HeatLevel } from "@/domain/scoring";
import { formatLongDate, isoWeekday, type LogicalDate } from "@/domain/time";
import { cn } from "@/lib/utils";

type Props = {
  /** Puntajes en orden ascendente; `percent: null` = día sin hábitos activos. */
  days: DayScore[];
  selected: LogicalDate | null;
  onSelect: (date: LogicalDate | null) => void;
  className?: string;
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DOW = ["L", "M", "X", "J", "V", "S", "D"];
const HEAT_BG: Record<HeatLevel, string> = {
  0: "bg-heat-0",
  1: "bg-heat-1",
  2: "bg-heat-2",
  3: "bg-heat-3",
  4: "bg-heat-4",
};

function monthOf(date: LogicalDate): number {
  return Number(date.slice(5, 7)) - 1;
}

/** Columnas de 7 días con el lunes arriba. */
function toWeeks(days: DayScore[]): Array<Array<DayScore | null>> {
  if (days.length === 0) return [];
  const weeks: Array<Array<DayScore | null>> = [];
  let week: Array<DayScore | null> = Array.from(
    { length: isoWeekday(days[0]!.date) - 1 },
    () => null,
  );

  for (const day of days) {
    week.push(day);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

function describe(day: DayScore): string {
  const parts = [day.percent === null ? "sin hábitos activos" : `${Math.round(day.percent)} %`];
  if (day.isRest) parts.push("día de descanso");
  if (day.hasUncoveredFall) parts.push("con una caída");
  return parts.join(", ");
}

/**
 * Heatmap del puntaje diario (SPEC §11.2).
 * Celda vacía = día sin hábitos activos (antes del inicio o en el futuro),
 * que no es lo mismo que 0 %. Se desplaza hasta hoy al montar.
 */
export function Heatmap({ days, selected, onSelect, className }: Props) {
  const weeks = useMemo(() => toWeeks(days), [days]);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [weeks.length]);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div ref={scroller} className="-mx-1 overflow-x-auto px-1 no-scrollbar">
        <div className="inline-flex gap-[3px]">
          <div className="mr-1 flex flex-col gap-[3px] pt-[14px]" aria-hidden="true">
            {DOW.map((letter, index) => (
              <span key={letter} className="h-[11px] text-[8px] leading-[11px] text-muted-foreground">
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
              <div key={first?.date ?? `hueco-${weekIndex}`} className="flex flex-col gap-[3px]">
                <span className="h-[11px] text-[8px] leading-[11px] text-muted-foreground">
                  {showMonth && first ? MONTHS[monthOf(first.date)] : ""}
                </span>
                {week.map((day, dayIndex) =>
                  day === null ? (
                    <span key={`vacio-${weekIndex}-${dayIndex}`} className="size-[11px]" />
                  ) : (
                    <Cell
                      key={day.date}
                      day={day}
                      selected={selected === day.date}
                      onSelect={onSelect}
                    />
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-1 text-[10px] uppercase tracking-widest text-muted-foreground">
        menos
        {([0, 1, 2, 3, 4] as HeatLevel[]).map((level) => (
          <span key={level} className={cn("size-[9px] rounded-[2px]", HEAT_BG[level])} />
        ))}
        más
      </div>
    </div>
  );
}

function Cell({
  day,
  selected,
  onSelect,
}: {
  day: DayScore;
  selected: boolean;
  onSelect: (date: LogicalDate | null) => void;
}) {
  const empty = day.percent === null;

  return (
    <button
      type="button"
      onClick={() => onSelect(selected ? null : day.date)}
      aria-label={`${formatLongDate(day.date)}: ${describe(day)}`}
      aria-pressed={selected}
      className={cn(
        "size-[11px] rounded-[2px] transition",
        empty ? "border border-white/8 bg-transparent" : HEAT_BG[day.level ?? 0],
        day.isRest && "ring-1 ring-white/30",
        day.hasUncoveredFall && "outline outline-1 outline-destructive/70",
        selected && "ring-2 ring-accent",
      )}
    />
  );
}
