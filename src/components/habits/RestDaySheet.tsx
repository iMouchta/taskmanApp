import { useState } from "react";

import { Button, Sheet, undoToast } from "@/components/ui";
import { useRestDays } from "@/data/hooks";
import { restDaysRepo } from "@/data/repos";
import { monthId, monthRange, formatLongDate, formatMonth, type LogicalDate } from "@/domain/time";

type Props = {
  today: LogicalDate;
  quotaPerMonth: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Día de descanso (SPEC §4.2): no cuenta para los hábitos buenos, pero los
 * malos siguen contando. Cupo mensual, con deshacer.
 */
export function RestDaySheet({ today, quotaPerMonth, open, onOpenChange }: Props) {
  const restDays = useRestDays();
  const [error, setError] = useState<string | null>(null);

  const month = monthId(today);
  const { start, end } = monthRange(month);
  const used = (restDays ?? []).filter((day) => day.date >= start && day.date <= end);
  const isRest = used.some((day) => day.date === today);
  const left = Math.max(0, quotaPerMonth - used.length);

  const toggle = async () => {
    setError(null);
    const result = await restDaysRepo.toggle(today, quotaPerMonth);
    if (!result.ok) {
      setError(
        result.reason === "quota-exhausted"
          ? `Ya usaste los ${quotaPerMonth} días de descanso de ${formatMonth(month)}.`
          : "Ese día ya era de descanso.",
      );
      return;
    }
    onOpenChange(false);
    if (result.restDay) {
      undoToast("Día de descanso marcado", async () => {
        await restDaysRepo.unmark(today);
      });
    } else {
      undoToast("Día de descanso quitado", async () => {
        await restDaysRepo.mark(today, quotaPerMonth);
      });
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={isRest ? "Quitar el día de descanso" : "Marcar día de descanso"}
      description={formatLongDate(today)}
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="block" variant="primary" onClick={() => void toggle()}>
            {isRest ? "Quitar" : "Marcar"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 text-xs leading-relaxed text-foreground/80">
        <p>
          Un día de descanso no cuenta para los hábitos buenos: ese día no suma ni resta y el heatmap
          lo marca aparte.
        </p>
        <p className="text-muted-foreground">
          Los hábitos malos siguen contando: una caída en día de descanso resta igual.
        </p>
        <p className="text-muted-foreground">
          Te quedan <span className="tabular-nums text-foreground/90">{left}</span> de{" "}
          {quotaPerMonth} este mes ({formatMonth(month)}).
        </p>
        {error && <p className="text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}
