import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { Button, Stepper } from "@/components/ui";
import { useAccounts, useHabits, useRewards, useSettings } from "@/data/hooks";
import { financeRepo, habitsRepo, rewardsRepo, settingsRepo } from "@/data/repos";
import { parseAmount } from "@/domain/money";
import type { Habit, Reward, Schedule } from "@/domain/schemas";
import { enableNotifications, notificationsSupported } from "@/pwa/notifications";

export const Route = createFileRoute("/bienvenida")({
  head: () => ({ meta: [{ title: "Flux — Bienvenida" }] }),
  component: OnboardingRoute,
});

const STEPS = ["Tu nombre", "Tu día", "Hábitos", "Recompensa", "Dinero", "Avisos"] as const;

const CURRENCIES = ["BOB", "USD", "EUR", "ARS", "MXN", "COP", "CLP", "PEN"];

function OnboardingRoute() {
  const navigate = useNavigate();
  const settings = useSettings();
  const habits = useHabits();
  const rewards = useRewards();
  const accounts = useAccounts();

  const [step, setStep] = useState(0);

  if (!settings || !habits || !rewards || !accounts) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md items-center justify-center px-4">
        <p className="text-xs text-muted-foreground">Preparando…</p>
      </main>
    );
  }

  const finish = async () => {
    await settingsRepo.finishOnboarding();
    await navigate({ to: "/" });
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="mb-6">
        <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          Paso {step + 1} de {STEPS.length}
        </p>
        <h1 className="mt-2 text-lg text-foreground">{STEPS[step]}</h1>
        <div className="mt-4 flex gap-1" aria-hidden>
          {STEPS.map((label, index) => (
            <span
              key={label}
              className={`h-0.5 flex-1 rounded-full ${index <= step ? "bg-accent" : "bg-white/12"}`}
            />
          ))}
        </div>
      </header>

      <div className="flex-1">
        {step === 0 && <NameStep name={settings.displayName} />}
        {step === 1 && <DayStep dayStartHour={settings.dayStartHour} timezone={settings.timezone} />}
        {step === 2 && <HabitsStep habits={habits} />}
        {step === 3 && <RewardStep reward={rewards[0] ?? null} />}
        {step === 4 && <MoneyStep currency={settings.currency} accountCount={accounts.length} />}
        {step === 5 && <NotificationsStep />}
      </div>

      <footer className="mt-6 flex gap-2">
        {step > 0 && (
          <Button size="block" variant="ghost" onClick={() => setStep(step - 1)}>
            Atrás
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <>
            <Button size="block" variant="outline" onClick={() => void finish()}>
              Saltar
            </Button>
            <Button size="block" variant="accent" onClick={() => setStep(step + 1)}>
              Seguir
            </Button>
          </>
        ) : (
          <Button size="block" variant="accent" onClick={() => void finish()}>
            Empezar
          </Button>
        )}
      </footer>
    </main>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{children}</p>;
}

function NameStep({ name }: { name: string }) {
  const [value, setValue] = useState(name);

  return (
    <section>
      <input
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          void settingsRepo.update({ displayName: event.target.value });
        }}
        placeholder="¿Cómo te llamamos?"
        aria-label="Tu nombre"
        className="min-h-12 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
      />
      <Hint>
        Solo se usa para saludarte. Puedes dejarlo vacío y cambiarlo cuando quieras en Ajustes.
      </Hint>
    </section>
  );
}

function DayStep({ dayStartHour, timezone }: { dayStartHour: number; timezone: string }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-xs text-foreground/90">El día empieza a las</span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            Antes de esa hora, lo que registres cuenta como ayer.
          </span>
        </span>
        <Stepper
          label="Hora de inicio del día"
          value={dayStartHour}
          min={0}
          max={6}
          unit="h"
          onChange={(value) => void settingsRepo.update({ dayStartHour: value })}
        />
      </div>

      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-xs text-foreground/90">Zona horaria</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{timezone} · la del dispositivo</p>
      </div>
    </section>
  );
}

function HabitsStep({ habits }: { habits: Habit[] }) {
  return (
    <section>
      <p className="text-xs text-foreground/90">Estos son los hábitos con los que empiezas.</p>
      <Hint>
        Apaga los que no quieras: quedan archivados y puedes recuperarlos. Luego añades los tuyos
        desde la pantalla de hábitos.
      </Hint>

      <ul className="mt-4 flex flex-col divide-y divide-white/8">
        {habits.map((habit) => (
          <li key={habit.id} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block truncate text-xs text-foreground/90">
                {habit.emoji} {habit.name}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                {describeSchedule(habit)}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={habit.archivedAt === null}
              aria-label={habit.name}
              onClick={() => {
                void (habit.archivedAt === null
                  ? habitsRepo.archive(habit.id)
                  : habitsRepo.unarchive(habit.id));
              }}
              className={`min-h-11 min-w-16 shrink-0 rounded-md border px-3 text-[11px] ${
                habit.archivedAt === null
                  ? "border-accent/40 text-accent"
                  : "border-white/10 text-muted-foreground"
              }`}
            >
              {habit.archivedAt === null ? "Sí" : "No"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function describeSchedule(habit: Habit): string {
  const schedule: Schedule | undefined = habit.versions.at(-1)?.schedule;
  if (!schedule) return "";
  if (habit.polarity === "quit") return "Hábito malo · se registran las caídas";
  if (schedule.type === "daily") return "Todos los días";
  if (schedule.type === "perWeek") return `${schedule.times} veces por semana`;
  return "Días elegidos de la semana";
}

function RewardStep({ reward }: { reward: Reward | null }) {
  if (!reward) {
    return (
      <section>
        <p className="text-xs text-foreground/90">Sin recompensas por ahora.</p>
        <Hint>Puedes crearlas más tarde desde la pantalla de recompensas.</Hint>
      </section>
    );
  }

  return (
    <section>
      <p className="text-xs text-foreground/90">
        {reward.emoji} {reward.name}
      </p>
      <Hint>
        Cada semana ganas unidades según tu puntaje. Se acumulan, y con ellas puedes cubrir una
        caída sin que te reste.
      </Hint>

      <ul className="mt-4 flex flex-col gap-3">
        {reward.tiers.map((tier, index) => (
          <li key={index} className="flex items-center justify-between gap-3">
            <span className="text-xs text-foreground/90">Desde {tier.minWeekPercent} %</span>
            <Stepper
              label={`Unidades desde ${tier.minWeekPercent} %`}
              value={tier.units}
              min={0}
              max={20}
              onChange={(units) => {
                const tiers = reward.tiers.map((item, position) =>
                  position === index ? { ...item, units } : item,
                );
                void rewardsRepo.update(reward.id, { tiers });
              }}
            />
          </li>
        ))}

        <li className="flex items-center justify-between gap-3 border-t border-white/8 pt-3">
          <span className="min-w-0">
            <span className="block text-xs text-foreground/90">Tope acumulado</span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              Para que no se acumulen sin fin.
            </span>
          </span>
          <Stepper
            label="Tope acumulado"
            value={reward.maxStock ?? 0}
            min={0}
            max={50}
            onChange={(maxStock) =>
              void rewardsRepo.update(reward.id, { maxStock: maxStock === 0 ? null : maxStock })
            }
          />
        </li>
      </ul>
    </section>
  );
}

function MoneyStep({
  currency,
  accountCount,
}: {
  currency: string | null;
  accountCount: number;
}) {
  const [name, setName] = useState("");
  const [initial, setInitial] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const addAccount = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setMessage("Ponle un nombre a la cuenta.");
      return;
    }
    const initialBalance = initial.trim() === "" ? 0 : parseAmount(initial);
    if (initialBalance === null) {
      setMessage("El saldo no se entiende. Prueba con 1250,00.");
      return;
    }

    await financeRepo.addAccount({
      name: trimmed,
      emoji: "▣",
      kind: "cash",
      initialBalance,
    });
    setName("");
    setInitial("");
    setMessage(`"${trimmed}" añadida.`);
  };

  return (
    <section className="flex flex-col gap-5">
      <div>
        <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">Moneda</p>
        <div className="flex flex-wrap gap-2">
          {CURRENCIES.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={currency === code}
              onClick={() => void settingsRepo.update({ currency: code })}
              className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                currency === code
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-white/10 text-foreground/70"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
          Cuentas ({accountCount})
        </p>
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Efectivo"
            aria-label="Nombre de la cuenta"
            className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
          <input
            value={initial}
            onChange={(event) => setInitial(event.target.value)}
            inputMode="decimal"
            placeholder="0,00"
            aria-label="Saldo inicial"
            className="min-h-11 w-28 rounded-lg border border-white/10 bg-transparent px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground"
          />
        </div>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void addAccount()}>
          Añadir cuenta
        </Button>
        {message && <p className="mt-2 text-[11px] text-muted-foreground">{message}</p>}
      </div>

      <Hint>Las finanzas son opcionales: si no las usas, puedes saltarte este paso.</Hint>
    </section>
  );
}

function NotificationsStep() {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const enable = async () => {
    setBusy(true);
    const result = await enableNotifications();
    setMessage(
      result.ok
        ? "Listo. Te avisaré de tus recordatorios y resúmenes."
        : result.status === "unconfigured"
          ? "El servidor aún no tiene claves de notificación. Puedes activarlas luego desde Ajustes."
          : result.status === "denied"
            ? "No se concedió el permiso. Puedes volver a intentarlo desde Ajustes."
            : "Este navegador no admite notificaciones. Instala la app para recibirlas.",
    );
    setBusy(false);
  };

  return (
    <section>
      <p className="text-xs text-foreground/90">¿Quieres que te avise?</p>
      <Hint>
        Recordatorios de tus hábitos y un resumen al final del día. Nada de ruido: respeta tus horas
        de silencio y puedes apagarlo cuando quieras.
      </Hint>

      <Button
        variant="outline"
        size="sm"
        className="mt-4"
        disabled={busy || !notificationsSupported()}
        onClick={() => void enable()}
      >
        Activar notificaciones
      </Button>

      {!notificationsSupported() && (
        <Hint>
          En este navegador no están disponibles. Instala la app desde Ajustes para recibirlas.
        </Hint>
      )}

      {message && <p className="mt-3 text-[11px] text-muted-foreground">{message}</p>}
    </section>
  );
}
