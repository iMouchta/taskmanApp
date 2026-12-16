import { Button, Sheet } from "@/components/ui";
import type { WeeklyCloseSummary } from "@/data/weeklyClose";
import { weekRange } from "@/domain/time";

type Props = {
  summary: WeeklyCloseSummary[];
  onDismiss: () => void;
};

/** Resumen del cierre, la primera vez que se abre la app en la semana nueva. */
export function WeekCloseSheet({ summary, onDismiss }: Props) {
  if (summary.length === 0) return null;

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onDismiss()}
      title={summary.length === 1 ? "Cierre de semana" : "Semanas cerradas"}
      description="Lo que ganaste mientras tanto."
      footer={
        <Button size="block" variant="primary" onClick={onDismiss}>
          Entendido
        </Button>
      }
    >
      <ul className="flex flex-col gap-4">
        {summary.map((week) => {
          const { start, end } = weekRange(week.weekId);
          return (
            <li key={week.weekId}>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                {week.weekId} · {start} → {end}
              </p>
              <p className="mt-1 font-display text-2xl tracking-[0.04em] text-foreground">
                {week.weekPercent === null ? "—" : `${Math.round(week.weekPercent)} %`}
              </p>
              {week.grants.length === 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">Sin recompensas activas.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {week.grants.map((grant) => (
                    <li key={grant.rewardId} className="text-xs text-foreground/85">
                      {grant.units > 0 ? (
                        <span className="text-accent">
                          +{grant.units} {grant.unitLabel}
                          {grant.units === 1 ? "" : "s"}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Sin recompensa esta vez</span>
                      )}
                      <span className="text-muted-foreground">
                        {" "}
                        · {grant.rewardName} · reserva {grant.balance}
                      </span>
                      {grant.lost > 0 && (
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          Reserva llena: se perdió {grant.lost} {grant.unitLabel}
                          {grant.lost === 1 ? "" : "s"}.
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
