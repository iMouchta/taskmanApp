import { Link } from "@tanstack/react-router";

import { useDayScore, useHabitsForDay } from "@/data/hooks";
import { formatLongDate, type LogicalDate, type TimeSettings } from "@/domain/time";

type Props = {
  date: LogicalDate;
  settings: TimeSettings;
};

/** Detalle del día elegido en el heatmap: hábitos, caídas, puntos y enlace. */
export function DayDetail({ date, settings }: Props) {
  const score = useDayScore(date, settings);
  const states = useHabitsForDay(date, settings);

  const builds = (states ?? []).filter((state) => state.habit.polarity === "build");
  const falls = (states ?? []).filter(
    (state) => state.habit.polarity === "quit" && state.value > 0,
  );

  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-foreground first-letter:uppercase">{formatLongDate(date)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {score === undefined
              ? "…"
              : score.percent === null
                ? "Sin hábitos activos ese día."
                : `${Math.round(score.percent)} % · ${score.points} de ${score.expected} puntos`}
            {score?.isRest ? " · descanso" : ""}
          </p>
        </div>
        <Link
          to="/resumen/dia/$fecha"
          params={{ fecha: date }}
          className="shrink-0 rounded-md border border-white/10 px-2 py-1 text-[11px] text-foreground/80"
        >
          Ver resumen
        </Link>
      </div>

      {builds.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {builds.map((state) => (
            <li key={state.habit.id} className="flex items-center gap-2 text-xs">
              <span
                className={`grid size-4 place-items-center rounded-[3px] border ${
                  state.credit >= 1
                    ? "border-accent bg-accent/80 text-accent-foreground"
                    : "border-white/15 text-transparent"
                }`}
                aria-hidden="true"
              >
                ✓
              </span>
              <span className={state.credit >= 1 ? "text-foreground/85" : "text-foreground/55"}>
                {state.habit.name}
              </span>
              {!state.due && (
                <span className="ml-auto text-[10px] uppercase tracking-widest text-muted-foreground">
                  no tocaba
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {falls.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-white/8 pt-3">
          {falls.map((state) => (
            <li key={state.habit.id} className="flex items-center gap-2 text-xs text-destructive">
              <span aria-hidden="true">✖</span>
              <span>
                {state.habit.name} · {state.value}
                {state.covered > 0 ? ` (${state.covered} con reserva)` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
