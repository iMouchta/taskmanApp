import { useState } from "react";

import { Button, Sheet } from "@/components/ui";
import { habitsRepo } from "@/data/repos";
import { orderedVersions, versionAt } from "@/domain/habits";
import type {
  Difficulty,
  Habit,
  IsoWeekday,
  Measure,
  Polarity,
  Reminder,
  Routine,
  Schedule,
  Tone,
} from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: LogicalDate;
  routines: Routine[];
  /** Sin hábito, crea uno nuevo. */
  habit?: Habit;
  onSaved?: (habit: Habit) => void;
};

const WEEKDAYS: Array<{ value: IsoWeekday; label: string }> = [
  { value: 1, label: "L" },
  { value: 2, label: "M" },
  { value: 3, label: "X" },
  { value: 4, label: "J" },
  { value: 5, label: "V" },
  { value: 6, label: "S" },
  { value: 7, label: "D" },
];

const DIFFICULTY_HELP: Record<Difficulty, string> = {
  1: "Fácil · peso 10",
  2: "Media · peso 20",
  3: "Difícil · peso 30",
};

type MeasureKind = Measure["kind"];
type ScheduleKind = Schedule["type"];

/** Alta y edición de un hábito, con el versionado del SPEC §3.2. */
export function HabitFormSheet({ open, onOpenChange, today, routines, habit, onSaved }: Props) {
  const current = habit ? (versionAt(habit, today) ?? orderedVersions(habit).at(-1)!) : null;

  const [name, setName] = useState(habit?.name ?? "");
  const [emoji, setEmoji] = useState(habit?.emoji ?? "✦");
  const [polarity, setPolarity] = useState<Polarity>(habit?.polarity ?? "build");
  const [routineId, setRoutineId] = useState<string | null>(habit?.routineId ?? null);
  const [tone] = useState<Tone>(habit?.tone ?? "cyan");

  const [measureKind, setMeasureKind] = useState<MeasureKind>(current?.measure.kind ?? "check");
  const [targetMin, setTargetMin] = useState(
    current?.measure.kind === "duration" ? current.measure.targetMin : 10,
  );
  const [count, setCount] = useState(
    current?.measure.kind === "count" ? current.measure.target : 1,
  );
  const [unit, setUnit] = useState(
    current?.measure.kind === "count" ? current.measure.unit : "veces",
  );

  const [scheduleKind, setScheduleKind] = useState<ScheduleKind>(
    current?.schedule.type ?? "daily",
  );
  const [days, setDays] = useState<IsoWeekday[]>(
    current?.schedule.type === "weekdays" ? current.schedule.days : [1, 3, 5],
  );
  const [times, setTimes] = useState<number>(
    current?.schedule.type === "perWeek" ? current.schedule.times : 3,
  );
  const [difficulty, setDifficulty] = useState<Difficulty>(current?.difficulty ?? 1);
  const [reminders, setReminders] = useState<Reminder[]>(habit?.reminders ?? []);
  const [applyToPast, setApplyToPast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const measure = buildMeasure(polarity, measureKind, { targetMin, count, unit });
  const schedule = buildSchedule(polarity, scheduleKind, { days, times });

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Ponle un nombre al hábito.");
      return;
    }

    if (!habit) {
      const created = await habitsRepo.add({
        name: trimmed,
        emoji,
        polarity,
        schedule,
        measure,
        difficulty,
        effectiveFrom: today,
        routineId,
        tone,
        reminders: polarity === "quit" ? [] : reminders,
      });
      onOpenChange(false);
      onSaved?.(created);
      return;
    }

    await habitsRepo.update(habit.id, {
      name: trimmed,
      emoji,
      routineId,
      reminders: polarity === "quit" ? [] : reminders,
    });
    const changes = { schedule, measure, difficulty };
    const updated = applyToPast
      ? await habitsRepo.changeRulesForAllTime(habit.id, changes)
      : await habitsRepo.changeRules(habit.id, changes, today);
    onOpenChange(false);
    if (updated) onSaved?.(updated);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={habit ? `Editar · ${habit.name}` : "Nuevo hábito"}
      description={
        habit
          ? "Los cambios de medida, frecuencia o dificultad crean una versión nueva."
          : "Nombre, tipo, medida y frecuencia."
      }
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="block" variant="accent" onClick={() => void save()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex gap-2">
          <input
            value={emoji}
            onChange={(event) => setEmoji(event.target.value.slice(0, 2) || "✦")}
            aria-label="Símbolo"
            className="min-h-11 w-14 rounded-lg border border-white/10 bg-transparent text-center text-lg text-foreground"
          />
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            aria-label="Nombre del hábito"
            className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </div>

        {!habit && (
          <Choice
            label="Tipo"
            value={polarity}
            options={[
              { value: "build", label: "Bueno" },
              { value: "quit", label: "Malo" },
            ]}
            onChange={(value) => {
              setPolarity(value);
              setMeasureKind(value === "quit" ? "count" : "check");
              setScheduleKind("daily");
            }}
          />
        )}

        {polarity === "build" ? (
          <>
            <Choice
              label="Medida"
              value={measureKind}
              options={[
                { value: "check", label: "Sí/no" },
                { value: "duration", label: "Duración" },
                { value: "count", label: "Cantidad" },
              ]}
              onChange={setMeasureKind}
            />

            {measureKind === "duration" && (
              <NumberField
                label="Meta en minutos"
                value={targetMin}
                min={1}
                max={600}
                onChange={setTargetMin}
              />
            )}

            {measureKind === "count" && (
              <div className="flex gap-2">
                <NumberField label="Meta" value={count} min={1} max={999} onChange={setCount} />
                <label className="flex-1">
                  <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
                    Unidad
                  </span>
                  <input
                    value={unit}
                    onChange={(event) => setUnit(event.target.value)}
                    className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground"
                  />
                </label>
              </div>
            )}

            <Choice
              label="Frecuencia"
              value={scheduleKind}
              options={[
                { value: "daily", label: "Diaria" },
                { value: "weekdays", label: "Días" },
                { value: "perWeek", label: "Por semana" },
              ]}
              onChange={setScheduleKind}
            />

            {scheduleKind === "weekdays" && (
              <div>
                <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                  Días de la semana
                </p>
                <div className="flex gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = days.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDays((previous) =>
                            active
                              ? previous.filter((value) => value !== day.value)
                              : [...previous, day.value].sort((a, b) => a - b),
                          )
                        }
                        className={`size-11 rounded-lg border text-xs transition ${
                          active
                            ? "border-accent/60 bg-accent/10 text-accent"
                            : "border-white/10 text-foreground/70"
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {scheduleKind === "perWeek" && (
              <NumberField
                label="Veces por semana"
                value={times}
                min={1}
                max={7}
                onChange={setTimes}
              />
            )}
          </>
        ) : (
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Unidad de la caída
            </span>
            <input
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              placeholder="cigarrillos"
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground"
            />
          </label>
        )}

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Dificultad
          </p>
          <div className="flex gap-1.5">
            {([1, 2, 3] as Difficulty[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={difficulty === value}
                onClick={() => setDifficulty(value)}
                className={`min-h-11 flex-1 rounded-lg border px-2 text-xs transition ${
                  difficulty === value
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                {DIFFICULTY_HELP[value]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            El peso decide cuánto suma (o resta) este hábito en el puntaje del día.
          </p>
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">Rutina</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={routineId === null}
              onClick={() => setRoutineId(null)}
              className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                routineId === null
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-white/10 text-foreground/70"
              }`}
            >
              Sin rutina
            </button>
            {routines.map((routine) => (
              <button
                key={routine.id}
                type="button"
                aria-pressed={routineId === routine.id}
                onClick={() => setRoutineId(routine.id)}
                className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                  routineId === routine.id
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                {routine.emoji} {routine.name}
              </button>
            ))}
          </div>
        </div>

        {polarity === "build" && (
          <RemindersField
            reminders={reminders}
            perWeek={scheduleKind === "perWeek"}
            onChange={setReminders}
          />
        )}

        {habit && (
          <label className="flex items-start gap-3 rounded-lg border border-white/10 p-3">
            <input
              type="checkbox"
              checked={applyToPast}
              onChange={(event) => setApplyToPast(event.target.checked)}
              className="mt-0.5 size-5 accent-[var(--color-accent)]"
            />
            <span className="text-xs text-foreground/85">
              Aplicar también al pasado
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Sin marcar, el cambio rige desde hoy y las semanas anteriores conservan su puntaje.
              </span>
            </span>
          </label>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}

/** Recordatorios del hábito (SPEC §9.1). */
function RemindersField({
  reminders,
  perWeek,
  onChange,
}: {
  reminders: Reminder[];
  /** `onlyIfBehind` solo tiene sentido con metas por semana. */
  perWeek: boolean;
  onChange: (reminders: Reminder[]) => void;
}) {
  const add = () => {
    onChange([
      ...reminders,
      {
        id: `rem-${Date.now().toString(36)}`,
        time: "08:00",
        days: [1, 2, 3, 4, 5, 6, 7],
        onlyIfBehind: false,
      },
    ]);
  };

  const patch = (id: string, changes: Partial<Reminder>) => {
    onChange(reminders.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  };

  return (
    <div>
      <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
        Recordatorios
      </p>

      {reminders.length === 0 && (
        <p className="mb-2 text-[11px] text-muted-foreground">
          Sin recordatorios. Puedes añadir uno y elegir a qué hora y qué días.
        </p>
      )}

      <div className="flex flex-col gap-3">
        {reminders.map((reminder) => (
          <div key={reminder.id} className="rounded-lg border border-white/10 p-3">
            <div className="flex items-center gap-2">
              <input
                type="time"
                aria-label="Hora del recordatorio"
                value={reminder.time}
                onChange={(event) => patch(reminder.id, { time: event.target.value })}
                className="min-h-11 rounded-md border border-white/10 bg-transparent px-2 text-xs"
              />
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() => onChange(reminders.filter((item) => item.id !== reminder.id))}
              >
                Quitar
              </Button>
            </div>

            <div className="mt-3 flex gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = reminder.days.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Día ${day.label}`}
                    onClick={() => {
                      const days = on
                        ? reminder.days.filter((value) => value !== day.value)
                        : [...reminder.days, day.value].sort((a, b) => a - b);
                      // Un recordatorio sin días no se enviaría nunca.
                      if (days.length > 0) patch(reminder.id, { days });
                    }}
                    className={`min-h-11 flex-1 rounded-md border text-[11px] transition ${
                      on ? "border-accent/60 bg-accent/10 text-accent" : "border-white/10 text-foreground/70"
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>

            {perWeek && (
              <label className="mt-3 flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={reminder.onlyIfBehind}
                  onChange={(event) => patch(reminder.id, { onlyIfBehind: event.target.checked })}
                  className="mt-0.5 size-5 accent-[var(--color-accent)]"
                />
                <span className="text-xs text-foreground/85">
                  Solo si vas con retraso
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    Avisa únicamente cuando la meta de la semana está en riesgo.
                  </span>
                </span>
              </label>
            )}
          </div>
        ))}
      </div>

      <Button variant="outline" size="sm" className="mt-3" onClick={add}>
        Añadir recordatorio
      </Button>
    </div>
  );
}

function buildMeasure(
  polarity: Polarity,
  kind: MeasureKind,
  values: { targetMin: number; count: number; unit: string },
): Measure {
  if (polarity === "quit") {
    return { kind: "count", target: 0, unit: values.unit.trim() || "veces" };
  }
  if (kind === "duration") return { kind: "duration", targetMin: values.targetMin };
  if (kind === "count") {
    return { kind: "count", target: values.count, unit: values.unit.trim() || "veces" };
  }
  return { kind: "check" };
}

function buildSchedule(
  polarity: Polarity,
  kind: ScheduleKind,
  values: { days: IsoWeekday[]; times: number },
): Schedule {
  if (polarity === "quit") return { type: "daily" };
  if (kind === "weekdays") {
    const days = values.days.length > 0 ? values.days : ([1] as IsoWeekday[]);
    return { type: "weekdays", days };
  }
  if (kind === "perWeek") {
    const times = Math.min(7, Math.max(1, values.times)) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
    return { type: "perWeek", times };
  }
  return { type: "daily" };
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <div className="flex gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-11 flex-1 rounded-lg border px-2 text-xs transition ${
              value === option.value
                ? "border-accent/60 bg-accent/10 text-accent"
                : "border-white/10 text-foreground/70"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex-1">
      <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <input
        inputMode="numeric"
        value={value}
        onChange={(event) => {
          const parsed = Number(event.target.value.replace(/\D/gu, ""));
          onChange(Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : min)));
        }}
        className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm tabular-nums text-foreground"
      />
    </label>
  );
}
