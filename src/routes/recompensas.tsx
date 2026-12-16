import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/recompensas")({
  head: () => ({ meta: [{ title: "Flux — Recompensas" }] }),
  component: RecompensasRoute,
});

function RecompensasRoute() {
  return (
    <AppShell title="Recompensas">
      {() => (
        <ComingSoon
          title="Recompensas"
          description="Saldo, tiers y el historial de la reserva llegan en la Fase 4."
        />
      )}
    </AppShell>
  );
}
