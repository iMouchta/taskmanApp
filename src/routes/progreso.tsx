import { createFileRoute, Link } from "@tanstack/react-router";

import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import {
  DailyScoreChart,
  QuitUnitsChart,
  TasksChart,
  WeeklyScoreChart,
} from "@/components/progress/Charts";
import { useProgress, quitUnitLabel, type HabitStats, type QuitStats } from "@/data/hooks";
import { formatPercent } from "@/domain/summaries";
import {
  formatShortDate,
  formatWeek,
  monthId as monthIdOf,
  weekId as weekIdOf,
  weekRange,
  type LogicalDate,
} from "@/domain/time";

export const Route = createFileRoute("/progreso")({
  head: () => ({ meta: [{ title: "Flux — Progreso" }] }),
  component: ProgresoRoute,
});

const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

function ProgresoRoute() {
  return <AppShell title="Progreso">{(context) => <Progress {...context} />}</AppShell>;
}

function Progress({ settings, today }: ShellContext) {
  const data = useProgress(today, settings);

  if (!data) {
    return <p className="py-10 text-center text-xs text-muted-foreground">Calculando…</p>;
  }

  const hasHistory = data.daily.some((score) => score.percent !== null);

  return (
    <div className="flex flex-col gap-6 pb-10">
      <SummaryLinks today={today} />

      {!hasHistory ? (
        <section className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center">
          <p className="text-xs text-foreground/90">Todavía no hay historial</p>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            En cuanto registres unos días, aquí verás tus tendencias.
          </p>
        </section>
      ) : (
        <>
          <Card title="Puntaje diario" hint="Últimos 30 días">
            <DailyScoreChart
              data={data.daily.map((score) => ({
                label: formatShortDate(score.date),
                percent: score.percent === null ? null : Math.round(score.percent),
              }))}
            />
          </Card>

          <Card title="Puntaje semanal" hint="Últimas 12 semanas">
            <WeeklyScoreChart
              threshold={settings.globalStreakThreshold}
              data={data.weekly.map((week) => ({
                label: formatWeek(week.weekId).replace("Semana ", "S"),
                percent: week.percent === null ? null : Math.round(week.percent),
              }))}
            />
            <p className="mt-2 text-[11px] text-muted-foreground">
              En verde, las semanas que llegaron al {settings.globalStreakThreshold} %.
            </p>
          </Card>
        </>
      )}

      {data.habits.length > 0 && (
        <Card title="Por hábito" hint="Últimos 90 días">
          <ul className="flex flex-col divide-y divide-white/8">
            {data.habits.map((stats) => (
              <HabitRow key={stats.habit.id} stats={stats} />
            ))}
          </ul>
        </Card>
      )}

      {data.quits.map((stats) => (
        <QuitCard key={stats.habit.id} stats={stats} today={today} />
      ))}

      <Card title="Tareas" hint="Completadas por semana">
        <TasksChart
          data={data.tasksByWeek.map((week) => ({
            label: formatWeek(week.weekId).replace("Semana ", "S"),
            completed: week.completed,
          }))}
        />
      </Card>
    </div>
  );
}

function SummaryLinks({ today }: { today: LogicalDate }) {
  const week = weekIdOf(today);
  const month = monthIdOf(today);

  return (
    <nav className="grid grid-cols-3 gap-2">
      {[
        { to: "/resumen/dia/$fecha", params: { fecha: today }, label: "Día" },
        { to: "/resumen/semana/$semana", params: { semana: week }, label: "Semana" },
        { to: "/resumen/mes/$mes", params: { mes: month }, label: "Mes" },
      ].map((entry) => (
        <Link
          key={entry.label}
          to={entry.to}
          params={entry.params}
          className="flex min-h-11 items-center justify-center rounded-lg border border-white/10 text-xs text-foreground/85"
        >
          {entry.label}
        </Link>
      ))}
    </nav>
  );
}

function HabitRow({ stats }: { stats: HabitStats }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <span className="min-w-0">
        <Link
          to="/habitos/$id"
          params={{ id: stats.habit.id }}
          className="block truncate text-xs text-foreground/90"
        >
          {stats.habit.emoji} {stats.habit.name}
        </Link>
        <span className="mt-1 block text-[11px] text-muted-foreground">
          {stats.done} de {stats.due} días
          {stats.streak.current > 0 && ` · racha ${stats.streak.current}`}
          {stats.worstWeekday &&
            ` · flojea los ${WEEKDAY_NAMES[stats.worstWeekday.weekday - 1]}`}
        </span>
      </span>
      <span className="shrink-0 text-xs tabular-nums text-foreground/90">
        {formatPercent(stats.rate)}
      </span>
    </li>
  );
}

function QuitCard({ stats, today }: { stats: QuitStats; today: LogicalDate }) {
  const unit = quitUnitLabel(stats.habit, today);

  return (
    <Card title={`${stats.habit.emoji} ${stats.habit.name}`} hint="Unidades por semana">
      <QuitUnitsChart
        data={stats.weeks.map((week) => ({
          label: formatWeek(week.weekId).replace("Semana ", "S"),
          covered: week.covered,
          uncovered: week.uncovered,
          earned: week.earned,
        }))}
      />

      <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
        <Stat label="Días limpios" value={String(stats.metrics.cleanDays)} />
        <Stat label="Sin descubiertas" value={String(stats.metrics.controlDays)} />
        <Stat
          label="Última caída"
          value={
            stats.metrics.daysSinceLastFall === null
              ? "nunca"
              : stats.metrics.daysSinceLastFall === 0
                ? "hoy"
                : `hace ${stats.metrics.daysSinceLastFall} d`
          }
        />
      </dl>

      <p className="mt-3 text-[11px] text-muted-foreground">
        {stats.totalUncovered === 0
          ? `Ninguna ${unit.replace(/s$/u, "")} sin cubrir en estas 12 semanas.`
          : `${stats.totalUncovered} sin cubrir en estas 12 semanas.`}
      </p>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/8 py-3">
      <dt className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">{title}</h2>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

/** Rango de una semana, para los textos. Se exporta para los tests. */
export function weekLabel(id: string): string {
  const { start, end } = weekRange(id);
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}
