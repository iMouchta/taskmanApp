import { CATEGORIES, type Category, type TaskPriority, type TaskStatus } from "@/lib/mock-data";

/**
 * Helpers de presentación del prototipo.
 *
 * Provisional: en la Fase 2 las categorías salen de Dexie y el formateo de
 * fechas pasa a `src/domain/time.ts` (SPEC §2.3). Aquí las fechas del fixture
 * son UTC y se formatean siempre con `timeZone: "UTC"` para que el día no se
 * desplace en husos negativos.
 */

const FALLBACK_CATEGORY: Category = {
  id: "sin-categoria",
  name: "Sin categoría",
  emoji: "·",
  tone: "cyan",
};

export function getCategory(categoryId: string): Category {
  return CATEGORIES.find((c) => c.id === categoryId) ?? FALLBACK_CATEGORY;
}

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

export function priorityLabel(priority: TaskPriority): string {
  return PRIORITY_LABELS[priority];
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  completed: "Hecha",
};

export function statusLabel(status: TaskStatus): string {
  return STATUS_LABELS[status];
}

/** Formatea "YYYY-MM-DD" como "lunes 3 de marzo" (es-ES, siempre en UTC). */
export function formatDay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

/** "YYYY-MM-DD" de una fecha, en UTC (provisional, ver nota de arriba). */
export function isoUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

/** Día de hoy en UTC. Lo reemplaza `today(now, settings)` de src/domain/time.ts. */
export function todayIsoUtc(): string {
  return isoUtc(new Date());
}

export type Tone = Category["tone"];

type ToneClasses = {
  bg: string;
  text: string;
  dot: string;
  ring: string;
};

const TONE_CLASSES: Record<Tone, ToneClasses> = {
  pink: {
    bg: "bg-neon-pink/15",
    text: "text-neon-pink",
    dot: "bg-neon-pink",
    ring: "ring-neon-pink/40",
  },
  cyan: {
    bg: "bg-neon-cyan/15",
    text: "text-neon-cyan",
    dot: "bg-neon-cyan",
    ring: "ring-neon-cyan/40",
  },
  lime: {
    bg: "bg-neon-lime/15",
    text: "text-neon-lime",
    dot: "bg-neon-lime",
    ring: "ring-neon-lime/40",
  },
  violet: {
    bg: "bg-neon-violet/15",
    text: "text-neon-violet",
    dot: "bg-neon-violet",
    ring: "ring-neon-violet/40",
  },
  amber: {
    bg: "bg-neon-amber/15",
    text: "text-neon-amber",
    dot: "bg-neon-amber",
    ring: "ring-neon-amber/40",
  },
};

export function toneClasses(tone: Tone): ToneClasses {
  return TONE_CLASSES[tone];
}
