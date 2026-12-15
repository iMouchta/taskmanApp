/**
 * Reporte de errores del cliente.
 *
 * Provisional (Fase 0): solo consola. En la Fase 6 se reemplaza por el envío
 * a `/api/client-errors` con cola offline, manteniendo esta misma firma.
 */
export type ErrorContext = Record<string, unknown>;

export function reportError(error: unknown, context: ErrorContext = {}): void {
  if (typeof window === "undefined") return;
  const payload = {
    route: window.location.pathname,
    ...context,
  };
  console.error("[flux] error", error, payload);
}
