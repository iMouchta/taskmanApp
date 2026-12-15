/**
 * Captura rápida de tareas — SPEC §8.2.
 *
 * Parser puro: recibe el texto, la fecha lógica de hoy y las categorías, y
 * devuelve los campos reconocidos más los chips que la UI muestra antes de
 * guardar. El texto que no es token se convierte en el título.
 *
 * Tokens:
 *   hoy · mañana · lun…dom       → scheduledDate
 *   plazo:vie · !vie             → dueDate
 *   !! · !!!                     → prioridad media / alta
 *   #prof                        → categoría (por id o por prefijo del nombre)
 *   30m · 1h · 1h30              → estimateMin
 *   @15:00                       → startTime
 */
import type { Category, TaskPriority } from "./schemas";
import { addDays, isoWeekday, isTimeOfDay, type IsoWeekday, type LogicalDate } from "./time";

export type QuickAddChip = {
  /** Texto que se mostró en el chip, ya normalizado. */
  label: string;
  kind: "scheduledDate" | "dueDate" | "priority" | "category" | "estimate" | "startTime";
  /** Token original tal como se escribió. */
  token: string;
};

export type QuickAddResult = {
  title: string;
  scheduledDate: LogicalDate | null;
  dueDate: LogicalDate | null;
  priority: TaskPriority;
  categoryId: string | null;
  estimateMin: number | null;
  startTime: string | null;
  chips: QuickAddChip[];
  /** Tokens que parecían serlo pero no se reconocieron (se dejan en el título). */
  unknownTokens: string[];
};

const WEEKDAY_TOKENS: Record<string, IsoWeekday> = {
  lun: 1,
  lunes: 1,
  mar: 2,
  martes: 2,
  mie: 3,
  mié: 3,
  mier: 3,
  miercoles: 3,
  miércoles: 3,
  jue: 4,
  jueves: 4,
  vie: 5,
  viernes: 5,
  sab: 6,
  sáb: 6,
  sabado: 6,
  sábado: 6,
  dom: 7,
  domingo: 7,
};

const WEEKDAY_LABELS: Record<IsoWeekday, string> = {
  1: "lunes",
  2: "martes",
  3: "miércoles",
  4: "jueves",
  5: "viernes",
  6: "sábado",
  7: "domingo",
};

/**
 * Minúsculas y sin puntuación final ("mañana," → "mañana").
 * Los signos `!` no se tocan: son tokens de prioridad y de plazo.
 */
function normalize(token: string): string {
  return token.toLowerCase().replace(/[.,;:?]+$/u, "");
}

/** Próxima aparición de un día de la semana, hoy incluido solo si coincide. */
function nextWeekday(todayDate: LogicalDate, weekday: IsoWeekday): LogicalDate {
  const current = isoWeekday(todayDate);
  const delta = (weekday - current + 7) % 7;
  return addDays(todayDate, delta === 0 ? 7 : delta);
}

function resolveDateToken(
  token: string,
  todayDate: LogicalDate,
): { date: LogicalDate; label: string } | null {
  const value = normalize(token);
  if (value === "hoy") return { date: todayDate, label: "hoy" };
  if (value === "mañana" || value === "manana") {
    return { date: addDays(todayDate, 1), label: "mañana" };
  }
  if (value === "pasado" || value === "pasadomañana" || value === "pasadomanana") {
    return { date: addDays(todayDate, 2), label: "pasado mañana" };
  }
  const weekday = WEEKDAY_TOKENS[value];
  if (weekday) {
    return { date: nextWeekday(todayDate, weekday), label: WEEKDAY_LABELS[weekday] };
  }
  return null;
}

/** "30m", "1h", "1h30", "90min", "2 h" (ya sin espacios). */
function resolveEstimate(token: string): number | null {
  const value = normalize(token);
  const hoursAndMinutes = /^(\d{1,2})h(\d{1,2})?$/.exec(value);
  if (hoursAndMinutes) {
    const hours = Number(hoursAndMinutes[1]);
    const minutes = hoursAndMinutes[2] ? Number(hoursAndMinutes[2]) : 0;
    const total = hours * 60 + minutes;
    return total > 0 ? total : null;
  }
  const minutesOnly = /^(\d{1,3})(m|min|mins)$/.exec(value);
  if (minutesOnly) {
    const total = Number(minutesOnly[1]);
    return total > 0 ? total : null;
  }
  return null;
}

function matchCategory(raw: string, categories: Category[]): Category | null {
  const value = normalize(raw);
  if (value === "") return null;
  const byId = categories.find((category) => category.id.toLowerCase() === value);
  if (byId) return byId;
  const byName = categories.find((category) => category.name.toLowerCase() === value);
  if (byName) return byName;
  const byPrefix = categories.filter((category) => category.name.toLowerCase().startsWith(value));
  return byPrefix.length === 1 ? byPrefix[0]! : null;
}

function formatEstimate(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "baja",
  medium: "media",
  high: "alta",
};

/** Parsea el texto de la barra de captura rápida. */
export function parseQuickAdd(
  text: string,
  options: { today: LogicalDate; categories?: Category[] },
): QuickAddResult {
  const categories = options.categories ?? [];
  const chips: QuickAddChip[] = [];
  const unknownTokens: string[] = [];
  const titleParts: string[] = [];

  let scheduledDate: LogicalDate | null = null;
  let dueDate: LogicalDate | null = null;
  let priority: TaskPriority = "low";
  let categoryId: string | null = null;
  let estimateMin: number | null = null;
  let startTime: string | null = null;

  const tokens = text.trim().split(/\s+/u).filter(Boolean);

  for (const token of tokens) {
    const lower = normalize(token);

    // Prioridad: !! / !!!
    if (/^!{2,3}$/.test(lower)) {
      priority = lower.length === 3 ? "high" : "medium";
      chips.push({ kind: "priority", label: `prioridad ${PRIORITY_LABELS[priority]}`, token });
      continue;
    }

    // Plazo: plazo:vie
    if (lower.startsWith("plazo:")) {
      const resolved = resolveDateToken(lower.slice("plazo:".length), options.today);
      if (resolved) {
        dueDate = resolved.date;
        chips.push({ kind: "dueDate", label: `plazo ${resolved.label}`, token });
      } else {
        unknownTokens.push(token);
        titleParts.push(token);
      }
      continue;
    }

    // Plazo abreviado: !vie
    if (lower.startsWith("!") && lower.length > 1) {
      const resolved = resolveDateToken(lower.slice(1), options.today);
      if (resolved) {
        dueDate = resolved.date;
        chips.push({ kind: "dueDate", label: `plazo ${resolved.label}`, token });
      } else {
        unknownTokens.push(token);
        titleParts.push(token);
      }
      continue;
    }

    // Categoría: #prof
    if (lower.startsWith("#") && lower.length > 1) {
      const category = matchCategory(lower.slice(1), categories);
      if (category) {
        categoryId = category.id;
        chips.push({ kind: "category", label: category.name, token });
      } else {
        unknownTokens.push(token);
        titleParts.push(token);
      }
      continue;
    }

    // Hora de inicio: @15:00
    if (lower.startsWith("@") && lower.length > 1) {
      const candidate = lower.slice(1);
      const padded = /^\d:\d{2}$/.test(candidate) ? `0${candidate}` : candidate;
      if (isTimeOfDay(padded)) {
        startTime = padded;
        chips.push({ kind: "startTime", label: padded, token });
      } else {
        unknownTokens.push(token);
        titleParts.push(token);
      }
      continue;
    }

    // Estimación: 30m, 1h, 1h30
    const estimate = resolveEstimate(lower);
    if (estimate !== null) {
      estimateMin = estimate;
      chips.push({ kind: "estimate", label: formatEstimate(estimate), token });
      continue;
    }

    // Fecha suelta: hoy, mañana, lun…dom
    const scheduled = resolveDateToken(lower, options.today);
    if (scheduled) {
      scheduledDate = scheduled.date;
      chips.push({ kind: "scheduledDate", label: scheduled.label, token });
      continue;
    }

    titleParts.push(token);
  }

  // Un plazo sin fecha programada: se planifica para el mismo día del plazo.
  if (scheduledDate === null && dueDate !== null) {
    scheduledDate = dueDate;
  }

  return {
    title: titleParts.join(" ").trim(),
    scheduledDate,
    dueDate,
    priority,
    categoryId,
    estimateMin,
    startTime,
    chips,
    unknownTokens,
  };
}
