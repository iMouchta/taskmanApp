import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/ajustes")({
  head: () => ({ meta: [{ title: "Flux — Ajustes" }] }),
  component: AjustesRoute,
});

function AjustesRoute() {
  return (
    <AppShell title="Ajustes">
      {() => (
        <ComingSoon
          title="Ajustes"
          description="Zona horaria, hora de corte, notificaciones y copias llegan en la Fase 11."
        />
      )}
    </AppShell>
  );
}
