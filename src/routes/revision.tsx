import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/revision")({
  head: () => ({ meta: [{ title: "Flux — Revisión rápida" }] }),
  component: ReviewRoute,
});

function ReviewRoute() {
  return (
    <AppShell title="Revisión">
      {() => (
        <ComingSoon
          title="Revisión rápida"
          description="El mazo de tarjetas con gestos (completar, mañana, empezar, saltar) llega en la Fase 5."
        />
      )}
    </AppShell>
  );
}
