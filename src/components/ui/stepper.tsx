import { cn } from "@/lib/utils";

type StepperProps = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  label: string;
  className?: string;
};

/** Contador con botones grandes; también se puede teclear el número. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  unit,
  label,
  className,
}: StepperProps) {
  const clamp = (next: number) => Math.min(max, Math.max(min, next));

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <button
        type="button"
        onClick={() => onChange(clamp(value - step))}
        disabled={value <= min}
        aria-label={`Quitar ${step} a ${label}`}
        className="grid size-11 place-items-center rounded-lg border border-white/10 bg-white/[0.02] text-lg text-foreground disabled:opacity-40"
      >
        −
      </button>
      <label className="flex flex-1 items-baseline justify-center gap-2">
        <span className="sr-only">{label}</span>
        <input
          inputMode="numeric"
          value={value}
          onChange={(event) => {
            const parsed = Number(event.target.value.replace(/\D/gu, ""));
            onChange(clamp(Number.isFinite(parsed) ? parsed : min));
          }}
          className="w-16 bg-transparent text-center font-display text-2xl tracking-[0.04em] text-foreground focus:outline-none"
        />
        {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
      </label>
      <button
        type="button"
        onClick={() => onChange(clamp(value + step))}
        disabled={value >= max}
        aria-label={`Sumar ${step} a ${label}`}
        className="grid size-11 place-items-center rounded-lg border border-white/10 bg-white/[0.02] text-lg text-foreground disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}
