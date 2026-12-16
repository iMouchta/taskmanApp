import { Link } from "@tanstack/react-router";

type Props = {
  title: string;
  /** Qué llegará aquí y en qué fase, en lenguaje llano. */
  description: string;
};

/** Pantalla aún no construida: dice qué irá aquí y ofrece una salida. */
export function ComingSoon({ title, description }: Props) {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center">
      <p className="font-display text-xl tracking-[0.04em] text-foreground">{title}</p>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{description}</p>
      <Link
        to="/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg border border-white/10 px-4 text-sm text-foreground"
      >
        Volver a Hoy
      </Link>
    </section>
  );
}
