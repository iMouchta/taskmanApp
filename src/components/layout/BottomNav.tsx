import { Link } from "@tanstack/react-router";

/** Navegación inferior de 5 pestañas (SPEC §11), con safe areas. */
const TABS = [
  { to: "/", label: "Hoy", glyph: "◉" },
  { to: "/habitos", label: "Hábitos", glyph: "▦" },
  { to: "/tareas", label: "Tareas", glyph: "✓" },
  { to: "/progreso", label: "Progreso", glyph: "◢" },
  { to: "/finanzas", label: "Finanzas", glyph: "₵" },
] as const;

export function BottomNav() {
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-background/95 backdrop-blur"
    >
      <ul className="mx-auto flex max-w-md items-stretch pb-[env(safe-area-inset-bottom)]">
        {TABS.map((tab) => (
          <li key={tab.to} className="flex-1">
            <Link
              to={tab.to}
              activeOptions={{ exact: tab.to === "/" }}
              className="flex min-h-14 flex-col items-center justify-center gap-1 text-muted-foreground transition data-[status=active]:text-accent"
            >
              <span aria-hidden="true" className="text-base leading-none">
                {tab.glyph}
              </span>
              <span className="text-[10px] uppercase tracking-widest">{tab.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
