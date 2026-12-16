import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { HabitFormSheet } from "@/components/habits/HabitFormSheet";
import { DayDetail } from "@/components/heatmap/DayDetail";
import { Heatmap } from "@/components/heatmap/Heatmap";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { Button } from "@/components/ui";
import {
  useDayScores,
  useHabitRate,
  useHabits,
  useHabitStreak,
  useQuitMetrics,
  useRewards,
  useRoutines,
  useWeekProjection,
  useWeekScore,
} from "@/data/hooks";
import { habitArchivedDate, habitStartDate } from "@/domain/habits";
import { nextTier, unitsForPercent } from "@/domain/rewards";
import type { Habit } from "@/domain/schemas";
import { addDays, weekId as weekIdOf, type LogicalDate, type TimeSettings } from "@/domain/time";

export const Route = createFileRoute("/habitos/")({
  head: () => ({ meta: [{ title: "Flux — Hábitos" }] }),
  component: HabitsRoute,
});

const HISTORY_DAYS = 118; // ~17 semanas

function HabitsRoute() {
  return <AppShell title="Hábitos">{(context) => <Habits {...context} />}</AppShell>;
}

function Habits({ settings, time, today }: ShellContext) {
  const habits = useHabits();
  const routines = useRoutines();
  const rewards = useRewards();
  const week = useWeekScore(weekIdOf(today), time);
  const plan = useWeekProjection(today, settings.globalStreakThreshold, time);
  const scores = useDayScores(addDays(today, -HISTORY_DAYS), today, time);

  const [selected, setSelected] = useState<LogicalDate | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const builds = (habits ?? []).filter((habit) => habit.polarity === "build");
  const quits = (habits ?? []).filter((habit) => habit.polarity === "quit");

  const weekPercent = week?.percent ?? null;

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            Últimas 17 semanas
          </h2>
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
            puntaje diario
          </span>
        </div>
        <Heatmap days={scores ?? []} selected={selected} onSelect={setSelected} />
        {selected && (
          <div className="mt-3">
            <DayDetail date={selected} settings={time} />
          </div>
        )}
      </section>

      <WeekCard
        percent={weekPercent}
        missing={plan?.pointsNeeded ?? null}
        target={settings.globalStreakThreshold}
        rewards={(rewards ?? []).map((reward) => ({
          id: reward.id,
          name: reward.name,
          unitLabel: reward.unitLabel,
          units: unitsForPercent(reward.tiers, weekPercent),
          next: nextTier(reward.tiers, weekPercent),
        }))}
      />

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            Hábitos buenos
          </h2>
          <Link to="/rutinas" className="text-[10px] uppercase tracking-widest text-foreground/70">
            Rutinas
          </Link>
        </div>
        {builds.length === 0 ? (
          <EmptyHabits onCreate={() => setFormOpen(true)} />
        ) : (
          <ul className="space-y-2">
            {builds.map((habit) => (
              <HabitListRow key={habit.id} habit={habit} today={today} time={time} />
            ))}
          </ul>
        )}
      </section>

      {quits.length > 0 && (
        <section>
          <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            Hábitos malos
          </h2>
          <ul className="space-y-2">
            {quits.map((habit) => (
              <QuitListRow key={habit.id} habit={habit} today={today} time={time} />
            ))}
          </ul>
        </section>
      )}

      <Button size="block" variant="accent" onClick={() => setFormOpen(true)}>
        Nuevo hábito
      </Button>

      {formOpen && (
        <HabitFormSheet
          open={formOpen}
          onOpenChange={setFormOpen}
          today={today}
          routines={routines ?? []}
        />
      )}
    </div>
  );
}

function EmptyHabits({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center">
      <p className="text-xs text-muted-foreground">
        Aún no hay hábitos. Empieza por uno pequeño que puedas sostener.
      </p>
      <Button className="mt-4" variant="accent" onClick={onCreate}>
        Crear el primero
      </Button>
    </div>
  );
}

function WeekCard({
  percent,
  missing,
  target,
  rewards,
}: {
  percent: number | null;
  missing: number | null;
  target: number;
  rewards: Array<{
    id: string;
    name: string;
    unitLabel: string;
    units: number;
    next: { tier: { minWeekPercent: number; units: number }; missingPercent: number } | null;
  }>;
}) {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Esta semana</h2>
      <p className="mt-2 font-display text-3xl tracking-[0.04em] text-foreground">
        {percent === null ? "—" : `${Math.round(percent)} %`}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {missing === null || missing <= 0
          ? `Por encima del umbral de racha (${target} %).`
          : `Faltan ${Math.round(missing)} puntos para el ${target} %.`}
      </p>

      {rewards.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-white/8 pt-3">
          {rewards.map((reward) => (
            <li key={reward.id} className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate text-foreground/85">{reward.name}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {reward.next
                  ? `+${reward.next.tier.units} al ${reward.next.tier.minWeekPercent} % · faltan ${Math.round(reward.next.missingPercent)} %`
                  : `+${reward.units} ${reward.unitLabel}${reward.units === 1 ? "" : "s"}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HabitListRow({
  habit,
  today,
  time,
}: {
  habit: Habit;
  today: LogicalDate;
  time: TimeSettings;
}) {
  const streak = useHabitStreak(habit.id, today, time);
  const rate = useHabitRate(habit.id, addDays(today, -29), today, time)?.rate ?? null;
  const archived = habitArchivedDate(habit, time) !== null;

  return (
    <li>
      <Link
        to="/habitos/$id"
        params={{ id: habit.id }}
        className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-3"
      >
        <span className="text-foreground/55" aria-hidden="true">
          {habit.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-foreground/90">
            {habit.name}
            {archived && (
              <span className="ml-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                archivado
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            desde {habitStartDate(habit)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[11px] tabular-nums text-accent">
            {streak?.current ?? 0}d
          </span>
          <span className="block text-[10px] uppercase tracking-widest text-muted-foreground">
            {rate === null ? "—" : `${Math.round(rate)} %`}
          </span>
        </span>
      </Link>
    </li>
  );
}

function QuitListRow({
  habit,
  today,
  time,
}: {
  habit: Habit;
  today: LogicalDate;
  time: TimeSettings;
}) {
  const metrics = useQuitMetrics(habit.id, today, time);

  return (
    <li>
      <Link
        to="/habitos/$id"
        params={{ id: habit.id }}
        className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-3"
      >
        <span className="text-foreground/55" aria-hidden="true">
          {habit.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-foreground/90">{habit.name}</span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            {metrics?.cleanDays ?? 0} días limpios · racha de control {metrics?.controlDays ?? 0}
          </span>
        </span>
        <span className="shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
          {metrics?.daysSinceLastFall === null || metrics === undefined
            ? "—"
            : `${metrics.daysSinceLastFall}d`}
        </span>
      </Link>
    </li>
  );
}

