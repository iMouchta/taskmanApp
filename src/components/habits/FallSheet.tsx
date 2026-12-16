import { useState } from "react";

import { Button, Sheet, Stepper } from "@/components/ui";
import { useReserveForHabit } from "@/data/hooks";
import { logsRepo } from "@/data/repos";
import { recloseWeekOf } from "@/data/weeklyClose";
import { coverableUnits } from "@/domain/rewards";
import type { Habit } from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";

import { DayPicker } from "./HabitLogSheet";

type Props = {
  habit: Habit;
  today: LogicalDate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Registrar una caída de un hábito malo (SPEC §3.2 y §6.2): cantidad, día y,
 * si hay saldo, cubrirla con la reserva.
 */
export function FallSheet({ habit, today, open, onOpenChange }: Props) {
  const reserve = useReserveForHabit(habit.id);
  const [units, setUnits] = useState(1);
  const [day, setDay] = useState<LogicalDate>(today);
  const [useReserve, setUseReserve] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const balance = reserve?.balance ?? 0;
  const covered = useReserve ? coverableUnits(balance, units) : 0;

  const save = async () => {
    try {
      await logsRepo.registerFall(
        {
          habit,
          date: day,
          units,
          reward: reserve?.reward ?? null,
          useReserve: useReserve && balance > 0,
        },
        today,
      );
      await recloseWeekOf({ date: day, today });
      onOpenChange(false);
      setUnits(1);
    } catch (cause) {
      setError(
        cause instanceof logsRepo.FutureDateError
          ? "No se pueden registrar días futuros."
          : "No se pudo guardar la caída.",
      );
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Registrar caída · ${habit.name}`}
      description="Sin culpa: anotarlo es lo que permite verlo."
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="block" variant="primary" onClick={() => void save()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Cantidad
          </p>
          <Stepper value={units} onChange={setUnits} min={1} max={99} label="unidades" />
        </div>

        <DayPicker day={day} today={today} onChange={setDay} />

        {reserve && (
          <label className="flex items-start gap-3 rounded-lg border border-white/10 p-3">
            <input
              type="checkbox"
              checked={useReserve}
              disabled={balance <= 0}
              onChange={(event) => setUseReserve(event.target.checked)}
              className="mt-0.5 size-5 accent-[var(--color-accent)]"
            />
            <span className="text-xs text-foreground/85">
              Usar de mi reserva (quedan {balance})
              <span className="mt-1 block text-[11px] text-muted-foreground">
                {balance <= 0
                  ? "Sin saldo todavía: la caída quedará sin cubrir."
                  : `Cubre ${covered} de ${units}; el resto resta puntos.`}
              </span>
            </span>
          </label>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}
