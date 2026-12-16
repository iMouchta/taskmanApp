import type { Category, TaskPriority, TaskStatus, Tone } from "@/domain/schemas";

/**
 * Helpers de presentación de las pantallas del prototipo.
 *
 * Las categorías vienen de Dexie (Fase 2) y las fechas se formatean con
 * `src/domain/time.ts`; aquí solo quedan etiquetas y clases de tono.
 */

const FALLBACK_CATEGORY = {
  id: "sin-categoria",
  name: "Sin categoría",
  emoji: "·",
  tone: "cyan" as const,
};

export type DisplayCategory = Pick<Category, "id" | "name" | "emoji" | "tone">;

/** La categoría de un registro, o una neutra si no tiene o ya no existe. */
export function getCategory(
  categoryId: string | null,
  categories: readonly DisplayCategory[],
): DisplayCategory {
  if (categoryId === null) return FALLBACK_CATEGORY;
  return categories.find((category) => category.id === categoryId) ?? FALLBACK_CATEGORY;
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
  discarded: "Descartada",
};

export function statusLabel(status: TaskStatus): string {
  return STATUS_LABELS[status];
}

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
