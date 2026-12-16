import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { ComingSoon } from "@/components/layout/ComingSoon";

export const Route = createFileRoute("/finanzas")({
  head: () => ({ meta: [{ title: "Flux — Finanzas" }] }),
  component: FinanzasRoute,
});

function FinanzasRoute() {
  return (
    <AppShell title="Finanzas">
      {() => (
        <ComingSoon
          title="Finanzas"
          description="Cuentas, movimientos y totales del mes llegan en la Fase 10."
        />
      )}
    </AppShell>
  );
}
