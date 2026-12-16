import { createFileRoute } from "@tanstack/react-router";

import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { SummaryLayout, SummaryList, SummarySection } from "@/components/progress/SummaryLayout";
import { useWeeklyCloseSummary } from "@/data/hooks";
import { formatPercent } from "@/domain/summaries";
import {
  addDays,
  formatShortDate,
  formatWeek,
  weekId as weekIdOf,
  weekRange,
} from "@/domain/time";

export const Route = createFileRoute("/resumen/semana/$semana")({
  head: () => ({ meta: [{ title: "Flux — Resumen de la semana" }] }),
  component: WeekSummaryRoute,
});

const WEEK_PATTERN = /^\d{4}-W\d{2}$/u;

function WeekSummaryRoute() {
  const { semana } = Route.useParams();
  return (
    <AppShell title="Resumen de la semana">
      {(context) => <WeekSummary {...context} semana={semana} />}
    </AppShell>
  );
}

function WeekSummary({ time, today, semana }: ShellContext & { semana: string }) {
  const valid = WEEK_PATTERN.test(semana);
  const summary = useWeeklyCloseSummary(valid ? semana : null, time);

  if (!valid) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Semana no válida.</p>;
  }
  if (!summary) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Calculando…</p>;
  }

  const { start, end } = weekRange(semana);
  const previousWeek = weekIdOf(addDays(start, -1));
  const nextWeek = weekIdOf(addDays(end, 1));
  const currentWeek = weekIdOf(today);
  const granted = summary.grants.filter((grant) => grant.units > 0);

  return (
    <SummaryLayout
      title={formatWeek(semana)}
      subtitle={`${formatShortDate(start)} – ${formatShortDate(end)}`}
      text={summary.text}
      previous={{
        to: "/resumen/semana/$semana",
        params: { semana: previousWeek },
        label: formatWeek(previousWeek),
      }}
      next={
        nextWeek <= currentWeek
          ? {
              to: "/resumen/semana/$semana",
              params: { semana: nextWeek },
              label: formatWeek(nextWeek),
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
        </p>
      </SummarySection>

      <SummarySection title="Recompensas">
        {granted.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Esta semana no llegó a ningún tramo. La siguiente empieza en cero.
          </p>
        ) : (
          <SummaryList
            items={granted.map((grant) => ({
              key: grant.rewardId,
              label: grant.name,
              value: `+${grant.units} · saldo ${grant.balance}`,
            }))}
          />
        )}
      </SummarySection>

      {(summary.bestHabit ?? summary.worstHabit) && (
        <SummarySection title="Hábitos">
          <SummaryList
            items={[
              ...(summary.bestHabit
                ? [
                    {
                      key: "best",
                      label: `Mejor · ${summary.bestHabit.name}`,
                      value: formatPercent(summary.bestHabit.percent),
                    },
                  ]
                : []),
              ...(summary.worstHabit
                ? [
                    {
                      key: "worst",
                      label: `Más flojo · ${summary.worstHabit.name}`,
                      value: formatPercent(summary.worstHabit.percent),
                    },
                  ]
                : []),
            ]}
          />
        </SummarySection>
      )}
    </SummaryLayout>
  );
}
