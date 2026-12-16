import { createFileRoute } from "@tanstack/react-router";

import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { SummaryLayout, SummaryList, SummarySection } from "@/components/progress/SummaryLayout";
import { useMonthlySummary } from "@/data/hooks";
import { formatAmount } from "@/domain/money";
import { formatPercent } from "@/domain/summaries";
import {
  addDays,
  formatMonth,
  formatWeek,
  monthId as monthIdOf,
  monthRange,
} from "@/domain/time";

export const Route = createFileRoute("/resumen/mes/$mes")({
  head: () => ({ meta: [{ title: "Flux — Resumen del mes" }] }),
  component: MonthSummaryRoute,
});

const MONTH_PATTERN = /^\d{4}-\d{2}$/u;

function MonthSummaryRoute() {
  const { mes } = Route.useParams();
  return (
    <AppShell title="Resumen del mes">
      {(context) => <MonthSummary {...context} mes={mes} />}
    </AppShell>
  );
}

function MonthSummary({ settings, time, today, mes }: ShellContext & { mes: string }) {
  const valid = MONTH_PATTERN.test(mes);
  const summary = useMonthlySummary(valid ? mes : null, time);

  if (!valid) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Mes no válido.</p>;
  }
  if (!summary) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Calculando…</p>;
  }

  const { start, end } = monthRange(mes);
  const previousMonth = monthIdOf(addDays(start, -1));
  const nextMonth = monthIdOf(addDays(end, 1));
  const currentMonth = monthIdOf(today);
  const currency = settings.currency;

  return (
    <SummaryLayout
      title={formatMonth(mes)}
      text={summary.text}
      previous={{
        to: "/resumen/mes/$mes",
        params: { mes: previousMonth },
        label: formatMonth(previousMonth),
      }}
      next={
        nextMonth <= currentMonth
          ? { to: "/resumen/mes/$mes", params: { mes: nextMonth }, label: formatMonth(nextMonth) }
          : null
      }
    >
      <SummarySection title="Puntaje">
        <p className="text-2xl tabular-nums text-foreground">
          {formatPercent(summary.averagePercent)}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Promedio del mes
          {summary.bestWeek &&
            ` · mejor ${formatWeek(summary.bestWeek.weekId).toLowerCase()} con ${formatPercent(
              summary.bestWeek.percent,
            )}`}
          {summary.restDaysUsed > 0 &&
            ` · ${summary.restDaysUsed} ${
              summary.restDaysUsed === 1 ? "día de descanso" : "días de descanso"
            }`}
        </p>
      </SummarySection>

      {summary.habitRates.length > 0 && (
        <SummarySection title="Tasa por hábito">
          <SummaryList
            items={summary.habitRates.map((rate) => ({
              key: rate.habitId,
              label: rate.name,
              value: formatPercent(rate.percent),
            }))}
          />
        </SummarySection>
      )}

      {summary.cleanDays.length > 0 && (
        <SummarySection title="Días limpios">
          <SummaryList
            items={summary.cleanDays.map((entry) => ({
              key: entry.habitId,
              label: entry.name,
              value: `${entry.days} ${entry.days === 1 ? "día" : "días"}`,
            }))}
          />
        </SummarySection>
      )}

      {currency && (summary.finance.income !== 0 || summary.finance.expense !== 0) && (
        <SummarySection title="Finanzas">
          <SummaryList
            items={[
              {
                key: "income",
                label: "Ingresos",
                value: formatAmount(summary.finance.income, currency),
              },
              {
                key: "expense",
                label: "Egresos",
                value: formatAmount(summary.finance.expense, currency),
              },
              { key: "net", label: "Neto", value: formatAmount(summary.finance.net, currency) },
            ]}
          />
        </SummarySection>
      )}
    </SummaryLayout>
  );
}
