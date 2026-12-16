import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { Toaster } from "../components/ui";
import { useBootstrap } from "../data/bootstrap";
import { usePwa } from "../pwa/usePwa";
import { reportError } from "../lib/report-error";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="mesh-bg flex min-h-dvh items-center justify-center px-5">
      <div className="max-w-sm text-center">
        <p className="font-display text-6xl tracking-[0.04em] text-foreground">404</p>
        <h1 className="mt-4 text-base font-semibold text-foreground">No encontramos esta página</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          La dirección no existe o se movió a otro sitio.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.02] px-4 text-sm font-medium text-foreground transition active:scale-[0.98]"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();

  useEffect(() => {
    reportError(error, { boundary: "root_error_component" });
  }, [error]);

  return (
    <div className="mesh-bg flex min-h-dvh items-center justify-center px-5">
      <div className="max-w-sm text-center">
        <h1 className="text-base font-semibold text-foreground">Esta pantalla no cargó</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo falló por nuestra parte. Tus datos están a salvo en el dispositivo.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-[0.98]"
          >
            Reintentar
          </button>
          <a
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.02] px-4 text-sm font-medium text-foreground transition active:scale-[0.98]"
          >
            Ir al inicio
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#070707" },
      { name: "color-scheme", content: "dark" },
      { title: "Flux" },
      {
        name: "description",
        content: "Hábitos, recompensas, tareas y finanzas. Uso personal, sin conexión.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icons/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icons/icon-192.png" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  // Siembra la base local la primera vez; no bloquea el render.
  useBootstrap();
  // Service worker, avisos de versión nueva y prompt de instalación.
  usePwa();

  // Las rutas anidadas se renderizan aquí: quitar <Outlet /> rompe toda la app.
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  );
}
