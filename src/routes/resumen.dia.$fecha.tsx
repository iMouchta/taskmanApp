import { createFileRoute } from "@tanstack/react-router";

import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { SummaryLayout, SummaryList, SummarySection } from "@/components/progress/SummaryLayout";
import { useDailySummary } from "@/data/hooks";
import { formatPercent } from "@/domain/summaries";
import {
  addDays,
  asLogicalDate,
  formatLongDate,
  isLogicalDate,
  type LogicalDate,
} from "@/domain/time";

export const Route = createFileRoute("/resumen/dia/$fecha")({
  head: () => ({ meta: [{ title: "Flux — Resumen del día" }] }),
  component: DaySummaryRoute,
});

function DaySummaryRoute() {
  const { fecha } = Route.useParams();
  return (
    <AppShell title="Resumen del día">
      {(context) => <DaySummary {...context} fecha={fecha} />}
    </AppShell>
  );
}

function DaySummary({ time, today, fecha }: ShellContext & { fecha: string }) {
  const valid = isLogicalDate(fecha);
  const date: LogicalDate | null = valid ? asLogicalDate(fecha) : null;
  const summary = useDailySummary(date, time);

  if (!valid) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Fecha no válida.</p>;
  }
  if (!summary || !date) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Calculando…</p>;
  }

  const previousDate = addDays(date, -1);
  const nextDate = addDays(date, 1);

  return (
    <SummaryLayout
      title={formatLongDate(date)}
      subtitle={date === today ? "Hoy, hasta ahora" : undefined}
      text={summary.text}
      previous={{
        to: "/resumen/dia/$fecha",
        params: { fecha: previousDate },
        label: formatLongDate(previousDate),
      }}
      next={
        nextDate <= today
          ? {
              to: "/resumen/dia/$fecha",
              params: { fecha: nextDate },
              label: formatLongDate(nextDate),
            }
          : null
      }
    >
      <SummarySection title="Puntaje">
        <p className="text-2xl tabular-nums text-foreground">
          {formatPercent(summary.score.percent)}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {summary.score.points} de {summary.score.expected} puntos
          {summary.score.isRest && " · día de descanso"}
        </p>
      </SummarySection>

      {summary.pendingHabits.length > 0 && (
        <SummarySection title={`Pendientes (${summary.pendingCount})`}>
          <SummaryList
            items={summary.pendingHabits.map((habit) => ({
              key: habit.habitId,
              label: habit.name,
            }))}
          />
        </SummarySection>
      )}

      {summary.falls.length > 0 && (
        <SummarySection title="Caídas">
          <SummaryList
            items={summary.falls.map((fall) => ({
              key: fall.habitId,
              label: fall.name,
              value:
                fall.uncovered === 0
                  ? `${fall.units} · cubiertas`
                  : `${fall.units} · ${fall.uncovered} sin cubrir`,
            }))}
          />
        </SummarySection>
      )}

      <SummarySection title="Tareas">
        <SummaryList
          items={[
            { key: "tomorrow", label: "Para mañana", value: String(summary.tomorrowTaskCount) },
            { key: "overdue", label: "Vencidas", value: String(summary.overdueTaskCount) },
          ]}
        />
      </SummarySection>
    </SummaryLayout>
  );
}
