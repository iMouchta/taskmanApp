import { useMemo, useState } from "react";
import type { HabitDay, Habit } from "@/lib/mock-data";

type Props = {
  history: HabitDay[];
  habits: Habit[];
  /** When set, only this habit counts (0 or 1). When null, uses ratio of done/total. */
  habitId: string | null;
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DOW = ["L", "M", "X", "J", "V", "S", "D"];

function levelFor(day: HabitDay, habits: Habit[], habitId: string | null): 0 | 1 | 2 | 3 | 4 {
  if (habitId) return day.done[habitId] ? 4 : 0;
  const total = habits.length;
  if (total === 0) return 0;
  const done = habits.reduce((n, h) => n + (day.done[h.id] ? 1 : 0), 0);
  const ratio = done / total;
  if (ratio === 0) return 0;
  if (ratio < 0.34) return 1;
  if (ratio < 0.67) return 2;
  if (ratio < 1) return 3;
  return 4;
}

/** "2026-03-09" → "lunes 9 de marzo" (las fechas del fixture son UTC). */
function formatCellDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

const HEAT_BG = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"] as const;

export function HabitHeatmap({ history, habits, habitId }: Props) {
  const [selected, setSelected] = useState<HabitDay | null>(null);

  // Build weekly columns. Monday-first weeks. Pad leading slots so column 0 starts on Monday.
  const columns = useMemo(() => {
    if (history.length === 0) return [] as Array<Array<HabitDay | null>>;
    // Convert JS getUTCDay (0=Sun..6=Sat) to Mon=0..Sun=6
    const monIdx = (jsDow: number) => (jsDow + 6) % 7;
    const first = new Date(history[0].date + "T00:00:00Z");
    const leadPad = monIdx(first.getUTCDay());
    const cells: Array<HabitDay | null> = [];
    for (let i = 0; i < leadPad; i++) cells.push(null);
    cells.push(...history);
    while (cells.length % 7 !== 0) cells.push(null);
    const cols: Array<Array<HabitDay | null>> = [];
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
    return cols;
  }, [history]);

  // Month labels: for each column, if first non-null cell is in the first week of a month, show that month.
  const monthLabels = useMemo(() => {
    return columns.map((col, idx) => {
      const cell = col.find(Boolean);
      if (!cell) return "";
      const d = new Date(cell.date + "T00:00:00Z");
      // show label only when month changes vs previous column's label OR first column
      const prev = columns[idx - 1]?.find(Boolean);
      const prevMonth = prev ? new Date(prev.date + "T00:00:00Z").getUTCMonth() : -1;
      return d.getUTCMonth() !== prevMonth ? MONTHS[d.getUTCMonth()] : "";
    });
  }, [columns]);

  return (
    <div>
      <div className="overflow-x-auto no-scrollbar">
        <div className="inline-flex flex-col gap-1">
          {/* Month row */}
          <div className="flex gap-[3px] pl-6">
            {monthLabels.map((m, i) => (
              <div
                key={i}
                className="w-[12px] shrink-0 text-[9px] uppercase tracking-widest text-muted-foreground"
              >
                {m}
              </div>
            ))}
          </div>
          <div className="flex gap-[3px]">
            {/* Day-of-week column */}
            <div className="flex flex-col gap-[3px] pr-1 pt-px">
              {DOW.map((d, i) => (
                <div
                  key={d}
                  className="grid h-[12px] w-4 place-items-center text-[9px] uppercase text-muted-foreground"
                  style={{ visibility: i % 2 === 0 ? "visible" : "hidden" }}
                >
                  {d}
                </div>
              ))}
            </div>
            {columns.map((col, ci) => (
              <div key={ci} className="flex flex-col gap-[3px]">
                {col.map((cell, ri) => {
                  if (!cell) return <div key={ri} className="h-[12px] w-[12px] rounded-[2px]" />;
                  const lvl = levelFor(cell, habits, habitId);
                  const isSel = selected?.date === cell.date;
                  return (
                    <button
                      key={ri}
                      onClick={() => setSelected(cell)}
                      aria-label={`${formatCellDate(cell.date)}: nivel ${lvl} de 4`}
                      className={`h-[12px] w-[12px] rounded-[2px] border transition ${HEAT_BG[lvl]} ${
                        isSel ? "border-foreground" : "border-white/5"
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
          {history.length} días
        </span>
        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">
          <span>menos</span>
          {HEAT_BG.map((c, i) => (
            <span key={i} className={`h-[10px] w-[10px] rounded-[2px] ${c}`} />
          ))}
          <span>más</span>
        </div>
      </div>

      {/* Selected day detail */}
      {selected && (
        <div className="mt-4 rounded-lg border border-white/8 bg-white/[0.02] p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-foreground/90">
              {new Date(selected.date + "T00:00:00Z").toLocaleDateString("es-ES", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: "UTC",
              })}
            </p>
            <button
              onClick={() => setSelected(null)}
              className="text-[10px] uppercase tracking-widest text-muted-foreground hover:text-foreground"
            >
              cerrar
            </button>
          </div>
          <ul className="mt-2 space-y-1">
            {habits.map((h) => {
              const ok = selected.done[h.id];
              return (
                <li key={h.id} className="flex items-center gap-2 text-xs">
                  <span
                    className={`grid size-4 place-items-center rounded-sm border ${
                      ok
                        ? "bg-accent/80 border-accent text-accent-foreground"
                        : "border-white/15 text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                  <span className={ok ? "text-foreground/90" : "text-foreground/40 line-through"}>
                    {h.name}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
