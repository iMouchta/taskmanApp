import { useEffect, useState, type ReactNode } from "react";

import { Link, useNavigate } from "@tanstack/react-router";

import { FocusOverlay } from "@/components/focus/FocusOverlay";
import { WeekCloseSheet } from "@/components/rewards/WeekCloseSheet";
import { Sheet } from "@/components/ui";
import {
  useDayScore,
  useGlobalStreak,
  useNow,
  useRewardStates,
  useSettings,
  useSyncStatus,
  useTimeSettings,
  useToday,
  useWeeklyClose,
} from "@/data/hooks";
import { formatLongDate, isBeforeDayStart, type LogicalDate, type TimeSettings } from "@/domain/time";
import type { Settings } from "@/domain/schemas";

import { BottomNav } from "./BottomNav";
import { ScoreRing } from "./ScoreRing";

export type ShellContext = {
  settings: Settings;
  time: TimeSettings;
  today: LogicalDate;
};

type Props = {
  /** Recibe lo que toda pantalla necesita: ajustes, zona y fecha lógica. */
  children: (context: ShellContext) => ReactNode;
  /** Cabecera propia de la pantalla (título corto). */
  title?: string;
};

/**
 * Marco de la app: cabecera con fecha lógica, racha, anillo y reserva, y
 * navegación inferior. Mientras Dexie responde muestra el esqueleto.
 */
export function AppShell({ children, title }: Props) {
  const settings = useSettings();
  const time = useTimeSettings();
  const today = useToday(time);
  // Cierra las semanas pendientes y avisa una sola vez (SPEC §6.2).
  const close = useWeeklyClose(today, time);

  return (
    <div className="mesh-bg min-h-dvh text-foreground">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        {settings && time && today ? (
          <>
            <Header settings={settings} time={time} today={today} title={title} />
            <SyncBanner />
            <main className="flex-1 px-5 pb-28 pt-2">{children({ settings, time, today })}</main>
            <FocusOverlay today={today} />
          </>
        ) : (
          <Skeleton />
        )}
        <BottomNav />
      </div>
      <WeekCloseSheet summary={close.summary} onDismiss={close.dismiss} />
      {settings && settings.onboardingDoneAt === null && <OnboardingRedirect />}
    </div>
  );
}

/**
 * Instalación nueva: lleva a la bienvenida una sola vez. Saltarla también marca
 * el onboarding como hecho, así que de aquí no se vuelve.
 */
function OnboardingRedirect() {
  const navigate = useNavigate();

  useEffect(() => {
    void navigate({ to: "/bienvenida" });
  }, [navigate]);

  return null;
}

/** Banner discreto: la app sigue funcionando sin sesión (ARCHITECTURE §5.4). */
function SyncBanner() {
  const status = useSyncStatus();
  if (status?.state !== "unauthorized") return null;

  return (
    <div className="mx-5 mt-2 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
      <p className="text-[11px] text-muted-foreground">
        Inicia sesión para sincronizar. Mientras tanto, todo se guarda aquí.
      </p>
      <Link
        to="/login"
        className="shrink-0 text-[10px] uppercase tracking-widest text-foreground/80"
      >
        Entrar
      </Link>
    </div>
  );
}

function Skeleton() {
  return (
    <main className="flex flex-1 items-center justify-center px-5">
      <div className="text-center">
        <p className="font-display text-2xl tracking-[0.04em] text-foreground">flux</p>
        <p className="mt-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          preparando tus datos
        </p>
      </div>
    </main>
  );
}

function Header({
  settings,
  time,
  today,
  title,
}: ShellContext & { title?: string }) {
  const score = useDayScore(today, time);
  const streak = useGlobalStreak(today, time, settings.globalStreakThreshold);
  const rewards = useRewardStates();
  const [menuOpen, setMenuOpen] = useState(false);
  // El reloj llega del store observable, nunca de `Date.now()` en el render.
  const now = useNow(60_000);

  const stillYesterday = isBeforeDayStart(now, time);
  const reserve = (rewards ?? []).reduce((sum, state) => sum + state.balance, 0);

  return (
    <header className="px-5 pb-3 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            {title ?? "Hoy"}
          </p>
          <h1 className="mt-1 truncate text-sm font-semibold text-foreground first-letter:uppercase">
            {formatLongDate(today)}
          </h1>
          {stillYesterday && (
            <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              aún cuenta como ayer
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className="rounded-md border border-white/10 px-2 py-1 text-[11px] tabular-nums text-foreground/80"
            title="Racha global"
          >
            <span aria-hidden="true">▲</span> {streak?.current ?? 0}d
          </span>
          {rewards && rewards.length > 0 && (
            <Link
              to="/recompensas"
              className="rounded-md border border-white/10 px-2 py-1 text-[11px] tabular-nums text-foreground/80"
              title="Reserva de recompensas"
            >
              <span aria-hidden="true">◆</span> {reserve}
            </Link>
          )}
          <ScoreRing
            percent={score?.percent ?? null}
            label={`Puntaje de hoy: ${
              score?.percent === null || score === undefined ? "sin datos" : `${Math.round(score.percent)} %`
            }`}
          />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Menú"
            className="grid size-11 place-items-center rounded-lg border border-white/10 text-foreground/80"
          >
            <span aria-hidden="true">⋯</span>
          </button>
        </div>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen} title="Menú" description="Atajos de la app">
        <nav className="flex flex-col gap-2">
          <Link
            to="/rutinas"
            onClick={() => setMenuOpen(false)}
            className="min-h-11 rounded-lg border border-white/10 px-4 py-3 text-sm text-foreground"
          >
            Rutinas
          </Link>
          <Link
            to="/recompensas"
            onClick={() => setMenuOpen(false)}
            className="min-h-11 rounded-lg border border-white/10 px-4 py-3 text-sm text-foreground"
          >
            Recompensas
          </Link>
          <Link
            to="/ajustes"
            onClick={() => setMenuOpen(false)}
            className="min-h-11 rounded-lg border border-white/10 px-4 py-3 text-sm text-foreground"
          >
            Ajustes
          </Link>
        </nav>
      </Sheet>
    </header>
  );
}
