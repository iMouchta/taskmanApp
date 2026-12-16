import { cn } from "@/lib/utils";

type Props = {
  /** 0–100, o null si no hay hábitos activos ese día (SPEC §13.7). */
  percent: number | null;
  size?: number;
  className?: string;
  label?: string;
};

/** Anillo con el puntaje del día. Sin datos muestra "—", nunca 0 %. */
export function ScoreRing({ percent, size = 56, className, label }: Props) {
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = percent === null ? 0 : Math.max(0, Math.min(100, percent));

  return (
    <div className={cn("relative grid place-items-center", className)} style={{ width: size, height: size }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="oklch(1 0 0 / 0.08)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="font-display text-xs tracking-[0.04em] text-foreground">
        {percent === null ? "—" : Math.round(percent)}
      </span>
      {label && <span className="sr-only">{label}</span>}
    </div>
  );
}
