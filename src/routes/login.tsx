import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui";
import { loginWithPassword } from "@/data/session";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Flux — Entrar" }] }),
  component: LoginRoute,
});

const MESSAGES: Record<string, string> = {
  "bad-password": "Contraseña incorrecta.",
  "rate-limited": "Demasiados intentos. Espera un momento.",
  "missing-csrf-header": "Petición bloqueada por seguridad. Recarga la página.",
};

function LoginRoute() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await loginWithPassword(password);
      if (result.ok) {
        void navigate({ to: "/" });
        return;
      }
      setError(
        MESSAGES[result.error] ??
          (result.retryAfterMs
            ? `Vuelve a intentarlo en ${Math.ceil(result.retryAfterMs / 60_000)} min.`
            : "No se pudo entrar."),
      );
    } catch {
      setError("Sin conexión con el servidor. La app sigue funcionando sin él.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mesh-bg flex min-h-dvh items-center justify-center px-5">
      <main className="w-full max-w-sm">
        <h1 className="font-display text-3xl tracking-[0.04em] text-foreground">flux</h1>
        <p className="mt-2 text-xs text-muted-foreground">
          Entra para sincronizar este dispositivo. Sin entrar, la app funciona igual, solo que sus
          datos se quedan aquí.
        </p>

        <form
          className="mt-8 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Contraseña
            </span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              className="min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.02] px-3 text-sm text-foreground"
            />
          </label>

          <Button type="submit" variant="primary" size="block" disabled={busy || password === ""}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </form>
      </main>
    </div>
  );
}
