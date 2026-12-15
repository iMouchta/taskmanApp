export type TaskStatus = "pending" | "in_progress" | "completed";
export type TaskPriority = "low" | "medium" | "high";

export type Category = {
  id: string;
  name: string;
  emoji: string;
  // tailwind class token name for the accent color
  tone: "pink" | "cyan" | "lime" | "violet" | "amber";
};

export type Task = {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  categoryId: string;
  // ISO-ish date "YYYY-MM-DD"
  date: string;
  // HH:MM
  startTime: string;
  durationMin: number;
  notes?: string[];
  isRoutine?: boolean;
};

export type Routine = {
  id: string;
  name: string;
  schedule: string; // "Mañana", "Tarde", "Noche"
  emoji: string;
  steps: { id: string; label: string; done: boolean; minutes: number }[];
  tone: Category["tone"];
};

export const CATEGORIES: Category[] = [
  { id: "prof", name: "Profesional", emoji: "✦", tone: "cyan" },
  { id: "salud", name: "Salud", emoji: "✿", tone: "lime" },
  { id: "domest", name: "Doméstica", emoji: "◆", tone: "amber" },
  { id: "ocio", name: "Ocio", emoji: "✺", tone: "pink" },
  { id: "rel", name: "Relaciones", emoji: "♡", tone: "violet" },
];

/**
 * Provisional (Fase 0): el fixture trabaja en UTC a propósito.
 * En la Fase 2 este archivo desaparece y la historia se genera con
 * `src/domain/time.ts` usando fechas lógicas reales (SPEC §2).
 */
const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate(),
  ).padStart(2, "0")}`;

const today = new Date();
const addDays = (n: number) => {
  const d = new Date(today);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

export const TASKS: Task[] = [
  {
    id: "t1",
    title: "Meditación de la mañana",
    description: "Respiración 4-7-8 durante 10 minutos para empezar con claridad.",
    status: "completed",
    priority: "medium",
    categoryId: "salud",
    date: iso(today),
    startTime: "07:00",
    durationMin: 10,
    isRoutine: true,
  },
  {
    id: "t2",
    title: "Revisar propuesta técnica v2",
    description:
      "Validar los cambios de arquitectura con el equipo de infraestructura antes de la reunión.",
    status: "in_progress",
    priority: "high",
    categoryId: "prof",
    date: iso(today),
    startTime: "09:30",
    durationMin: 60,
    notes: ["Incluir diagrama de despliegue", "Confirmar SLA con SRE"],
  },
  {
    id: "t3",
    title: "Sesión de cardio",
    description: "30 minutos de carrera continua suave + estiramientos.",
    status: "pending",
    priority: "medium",
    categoryId: "salud",
    date: iso(today),
    startTime: "12:30",
    durationMin: 40,
  },
  {
    id: "t4",
    title: "Llamar a mamá",
    description: "Confirmar plan del domingo y avisar de la reserva.",
    status: "pending",
    priority: "low",
    categoryId: "rel",
    date: iso(today),
    startTime: "15:00",
    durationMin: 20,
  },
  {
    id: "t5",
    title: "Leer 20 páginas",
    description: "Continuar con 'Atomic Habits', capítulo 6.",
    status: "pending",
    priority: "low",
    categoryId: "ocio",
    date: iso(today),
    startTime: "21:30",
    durationMin: 30,
    isRoutine: true,
  },
  {
    id: "t6",
    title: "Compra semanal",
    description: "Frutería + supermercado. Lista compartida con Laura.",
    status: "pending",
    priority: "medium",
    categoryId: "domest",
    date: addDays(1),
    startTime: "10:00",
    durationMin: 60,
  },
  {
    id: "t7",
    title: "Presentación trimestral",
    description: "Preparar slides y narrativa para el QBR.",
    status: "pending",
    priority: "high",
    categoryId: "prof",
    date: addDays(2),
    startTime: "11:00",
    durationMin: 90,
  },
  {
    id: "t8",
    title: "Cena con Diego",
    description: "Restaurante japonés del barrio. Reserva a las 21:00.",
    status: "pending",
    priority: "medium",
    categoryId: "rel",
    date: addDays(3),
    startTime: "21:00",
    durationMin: 120,
  },
];

export const ROUTINES: Routine[] = [
  {
    id: "r1",
    name: "Ritual de despertar",
    schedule: "Mañana",
    emoji: "☀",
    tone: "amber",
    steps: [
      { id: "s1", label: "Vaso de agua + limón", done: true, minutes: 2 },
      { id: "s2", label: "Meditación 10 min", done: true, minutes: 10 },
      { id: "s3", label: "Estiramientos", done: true, minutes: 8 },
      { id: "s4", label: "Diario — 3 intenciones", done: false, minutes: 5 },
    ],
  },
  {
    id: "r2",
    name: "Deep work",
    schedule: "Mañana",
    emoji: "✦",
    tone: "cyan",
    steps: [
      { id: "s1", label: "Bloque 50 min — proyecto principal", done: true, minutes: 50 },
      { id: "s2", label: "Pausa activa", done: false, minutes: 10 },
      { id: "s3", label: "Bloque 50 min — revisión", done: false, minutes: 50 },
    ],
  },
  {
    id: "r3",
    name: "Cierre del día",
    schedule: "Noche",
    emoji: "☾",
    tone: "violet",
    steps: [
      { id: "s1", label: "Revisar tareas de mañana", done: false, minutes: 5 },
      { id: "s2", label: "Lectura 20 páginas", done: false, minutes: 25 },
      { id: "s3", label: "Pantalla apagada — música", done: false, minutes: 15 },
    ],
  },
];

export const USER = {
  name: "Julián",
  initial: "J",
  streak: 28,
  bestStreak: 54,
  weeklyGoal: 42,
  weeklyDone: 31,
};

/* -------------------------------------------------------------------------- */
/* Habits + deterministic history for the GitHub-style heatmap                */
/* -------------------------------------------------------------------------- */

export type Habit = {
  id: string;
  name: string;
  emoji: string;
  schedule: "Mañana" | "Tarde" | "Noche";
};

export const HABITS: Habit[] = [
  { id: "h1", name: "Meditar 10 min", emoji: "✿", schedule: "Mañana" },
  { id: "h2", name: "Leer 20 páginas", emoji: "❍", schedule: "Noche" },
  { id: "h3", name: "Ejercicio", emoji: "✦", schedule: "Tarde" },
  { id: "h4", name: "Diario nocturno", emoji: "☾", schedule: "Noche" },
];

export type HabitDay = {
  /** YYYY-MM-DD */
  date: string;
  /** map of habitId -> done */
  done: Record<string, boolean>;
};

// Deterministic pseudo-random so SSR and client agree.
function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Produce N days of history ending today (UTC date string). */
export function buildHabitHistory(days = 119, refIso?: string): HabitDay[] {
  const base = new Date(`${refIso ?? iso(new Date())}T00:00:00Z`);
  const out: HabitDay[] = [];
  const rand = mulberry32(20260629);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() - i);
    const date = iso(d);
    const dow = d.getUTCDay(); // 0 sun .. 6 sat
    const done: Record<string, boolean> = {};
    for (const h of HABITS) {
      // Higher chance on weekdays for "Ejercicio" + "Meditar", lower on weekends
      let p = 0.6;
      if (h.id === "h3") p = dow === 0 || dow === 6 ? 0.4 : 0.75;
      if (h.id === "h1") p = 0.78;
      if (h.id === "h2") p = 0.55;
      if (h.id === "h4") p = 0.5;
      done[h.id] = rand() < p;
    }
    out.push({ date, done });
  }
  return out;
}
