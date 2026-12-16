import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";
import { formatLongDate, isLogicalDate } from "@/domain/time";

export const Route = createFileRoute("/resumen/dia/$fecha")({
  head: () => ({ meta: [{ title: "Flux — Resumen del día" }] }),
  component: DaySummaryRoute,
});

function DaySummaryRoute() {
  const { fecha } = Route.useParams();
  const label = isLogicalDate(fecha) ? formatLongDate(fecha) : fecha;

  return (
    <AppShell title="Resumen">
      {() => (
        <ComingSoon
          title={label}
          description="El resumen del día (hábitos, caídas, tareas y puntaje) llega en la Fase 9."
        />
      )}
    </AppShell>
  );
}
