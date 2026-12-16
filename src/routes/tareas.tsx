import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/tareas")({
  head: () => ({ meta: [{ title: "Flux — Tareas" }] }),
  component: TareasRoute,
});

function TareasRoute() {
  return (
    <AppShell title="Tareas">
      {() => (
        <ComingSoon
          title="Tareas"
          description="Captura rápida, vistas y subtareas llegan en la Fase 5. Mientras tanto, las tareas de hoy se ven en la pantalla de Hoy."
        />
      )}
    </AppShell>
  );
}
