/**
 * Gráficos de progreso (SPEC §11.4).
 *
 * Solo tokens del design system: verde para lo cumplido, `destructive` para
 * las caídas, y grises para todo lo demás. Sin tooltips de recharts por
 * defecto: se usa uno propio, mono y plano, para no romper la estética.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const AXIS = "oklch(0.55 0 0)";
const GRID = "oklch(0.22 0 0)";
const ACCENT = "var(--color-accent)";
const MUTED = "oklch(0.38 0 0)";

const axisProps = {
  stroke: AXIS,
  tick: { fill: AXIS, fontSize: 10, fontFamily: "var(--font-mono, monospace)" },
  tickLine: false,
  axisLine: { stroke: GRID },
} as const;

type TooltipEntry = { name?: string; value?: number | string; color?: string };

function FluxTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  format?: (value: number | string, name: string) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-md border border-white/12 bg-[oklch(0.12_0_0)] px-2.5 py-2 text-[11px] shadow-lg">
      <p className="text-muted-foreground">{label}</p>
      {payload.map((entry, index) => (
        <p key={index} className="mt-0.5 tabular-nums text-foreground">
          {format
            ? format(entry.value ?? 0, entry.name ?? "")
            : `${entry.name ?? ""}: ${entry.value ?? ""}`}
        </p>
      ))}
    </div>
  );
}

export type DailyPoint = { label: string; percent: number | null };

/** Puntaje diario de los últimos 30 días (línea). */
export function DailyScoreChart({ data }: { data: DailyPoint[] }) {
  return (
    <div className="h-40 w-full" role="img" aria-label="Puntaje diario de los últimos 30 días">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" interval={6} {...axisProps} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} width={34} {...axisProps} />
          <Tooltip
            cursor={{ stroke: GRID }}
            content={
              <FluxTooltip
                format={(value) => (value === null ? "sin hábitos" : `${String(value)} %`)}
              />
            }
          />
          <Line
            type="monotone"
            dataKey="percent"
            name="Puntaje"
            stroke={ACCENT}
            strokeWidth={1.5}
            dot={false}
            // Los días sin hábitos activos cortan la línea en vez de valer 0.
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export type WeeklyPoint = { label: string; percent: number | null };

/** Puntaje semanal de las últimas 12 semanas (barras). */
export function WeeklyScoreChart({ data, threshold }: { data: WeeklyPoint[]; threshold: number }) {
  return (
    <div className="h-40 w-full" role="img" aria-label="Puntaje de las últimas 12 semanas">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" interval={1} {...axisProps} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} width={34} {...axisProps} />
          <Tooltip
            cursor={{ fill: "oklch(1 0 0 / 0.04)" }}
            content={
              <FluxTooltip
                format={(value) => (value === null ? "sin hábitos" : `${String(value)} %`)}
              />
            }
          />
          <Bar dataKey="percent" name="Puntaje" radius={[2, 2, 0, 0]} isAnimationActive={false}>
            {data.map((point, index) => (
              <Cell
                key={index}
                // Por debajo del umbral la barra se apaga, no se vuelve roja:
                // una semana floja no es una caída.
                fill={(point.percent ?? 0) >= threshold ? ACCENT : MUTED}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type QuitPoint = { label: string; covered: number; uncovered: number; earned: number };

/** Hábitos malos: unidades por semana, cubiertas y no cubiertas (SPEC §11.4). */
export function QuitUnitsChart({ data }: { data: QuitPoint[] }) {
  return (
    <div className="h-40 w-full" role="img" aria-label="Unidades por semana, cubiertas y no cubiertas">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" interval={1} {...axisProps} />
          <YAxis allowDecimals={false} width={34} {...axisProps} />
          <Tooltip
            cursor={{ fill: "oklch(1 0 0 / 0.04)" }}
            content={<FluxTooltip format={(value, name) => `${name}: ${String(value)}`} />}
          />
          <Bar
            dataKey="covered"
            stackId="units"
            name="Cubiertas"
            fill={MUTED}
            isAnimationActive={false}
          />
          <Bar
            dataKey="uncovered"
            stackId="units"
            name="No cubiertas"
            fill="var(--color-destructive)"
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="earned"
            name="Ganadas"
            stroke={ACCENT}
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type TaskPoint = { label: string; completed: number };

/** Tareas completadas por semana (solo informativo). */
export function TasksChart({ data }: { data: TaskPoint[] }) {
  return (
    <div className="h-32 w-full" role="img" aria-label="Tareas completadas por semana">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" interval={1} {...axisProps} />
          <YAxis allowDecimals={false} width={34} {...axisProps} />
          <Tooltip
            cursor={{ fill: "oklch(1 0 0 / 0.04)" }}
            content={<FluxTooltip format={(value) => `${String(value)} tareas`} />}
          />
          <Bar
            dataKey="completed"
            name="Completadas"
            fill={MUTED}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
