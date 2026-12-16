import { Link } from "@tanstack/react-router";

/** Marco común de las tres pantallas de resumen (SPEC §9.2). */
export function SummaryLayout({
  title,
  subtitle,
  text,
  previous,
  next,
  children,
}: {
  title: string;
  subtitle?: string;
  /** El mismo texto que llevaría la notificación. */
  text: string;
  previous?: { to: string; params: Record<string, string>; label: string };
  next?: { to: string; params: Record<string, string>; label: string } | null;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5 pb-10">
      <header>
        <h1 className="text-base text-foreground">{title}</h1>
        {subtitle && <p className="mt-1 text-[11px] text-muted-foreground">{subtitle}</p>}
      </header>

      <p className="rounded-lg border border-white/8 bg-white/[0.02] p-4 text-xs leading-relaxed text-foreground/90">
        {text}
      </p>

      {children}

      {(previous ?? next) && (
        <nav className="flex gap-2">
          {previous && <NavLink {...previous} align="start" />}
          {next && <NavLink {...next} align="end" />}
        </nav>
      )}
    </div>
  );
}

function NavLink({
  to,
  params,
  label,
  align,
}: {
  to: string;
  params: Record<string, string>;
  label: string;
  align: "start" | "end";
}) {
  return (
    <Link
      // Las rutas de resumen son estáticas y conocidas; el tipado genérico de
      // Link no las alcanza desde un componente compartido.
      to={to as never}
      params={params as never}
      className={`flex min-h-11 flex-1 items-center rounded-lg border border-white/10 px-3 text-xs text-foreground/85 ${
        align === "start" ? "justify-start" : "justify-end"
      }`}
    >
      {align === "start" ? `← ${label}` : `${label} →`}
    </Link>
  );
}

export function SummarySection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="mb-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SummaryList({ items }: { items: Array<{ key: string; label: string; value?: string }> }) {
  return (
    <ul className="flex flex-col divide-y divide-white/8">
      {items.map((item) => (
        <li
          key={item.key}
          className="flex items-center justify-between gap-3 py-2.5 text-xs first:pt-0 last:pb-0"
        >
          <span className="min-w-0 truncate text-foreground/90">{item.label}</span>
          {item.value && (
            <span className="shrink-0 tabular-nums text-muted-foreground">{item.value}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
