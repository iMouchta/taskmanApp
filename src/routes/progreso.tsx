import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/progreso")({
  head: () => ({ meta: [{ title: "Flux — Progreso" }] }),
  component: ProgresoRoute,
});

function ProgresoRoute() {
  return (
    <AppShell title="Progreso">
      {() => (
        <ComingSoon
          title="Progreso"
          description="Tendencias, gráficos por hábito y resúmenes llegan en la Fase 9."
        />
      )}
    </AppShell>
  );
}
