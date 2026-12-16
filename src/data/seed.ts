/**
 * Datos iniciales (onboarding) y fixture de desarrollo.
 *
 * El fixture genera su historia con `src/domain` y fechas lógicas reales
 * (SPEC §2), no con `toISOString()`: sustituye a `lib/mock-data.ts`.
 */
import { versionAt } from "@/domain/habits";
import { uuidv7 } from "@/domain/ids";
import type { FinanceCategory, Habit, Routine, Settings, Tone } from "@/domain/schemas";
import {
  addDays,
  eachDay,
  isoWeekday,
  logicalDate,
  type LogicalDate,
  type TimeSettings,
} from "@/domain/time";

import { db as defaultDb, type FluxDatabase } from "./db";
import { getMeta, META_KEYS, setMeta } from "./meta";
import { financeRepo, habitsRepo, logsRepo, rewardsRepo, settingsRepo, tasksRepo } from "./repos";
import { categoriesRepo, routinesRepo } from "./repos";
import type { RepoContext } from "./repos/base";

/* -------------------------------------------------------------------------- */
/* Semillas                                                                     */
/* -------------------------------------------------------------------------- */

/** Categorías de tareas: las del prototipo (SPEC §8.1). */
export const SEED_CATEGORIES: Array<{ id: string; name: string; emoji: string; tone: Tone }> = [
  { id: "cat-prof", name: "Profesional", emoji: "✦", tone: "cyan" },
  { id: "cat-salud", name: "Salud", emoji: "✿", tone: "lime" },
  { id: "cat-domest", name: "Doméstica", emoji: "◆", tone: "amber" },
  { id: "cat-ocio", name: "Ocio", emoji: "✺", tone: "pink" },
  { id: "cat-rel", name: "Relaciones", emoji: "♡", tone: "violet" },
];

/** Rutinas por bloque del día (SPEC §4.1). */
export const SEED_ROUTINES: Array<{
  id: string;
  name: string;
  emoji: string;
  block: Routine["block"];
  tone: Tone;
}> = [
  { id: "rou-manana", name: "Mañana", emoji: "☀", block: "morning", tone: "amber" },
  { id: "rou-tarde", name: "Tarde", emoji: "◐", block: "afternoon", tone: "cyan" },
  { id: "rou-noche", name: "Noche", emoji: "☾", block: "night", tone: "violet" },
];

/** Categorías de finanzas (SPEC §10). */
export const SEED_FINANCE_CATEGORIES: Array<{
  id: string;
  name: string;
  emoji: string;
  kind: FinanceCategory["kind"];
}> = [
  { id: "fin-comida", name: "Comida", emoji: "✸", kind: "expense" },
  { id: "fin-transporte", name: "Transporte", emoji: "➤", kind: "expense" },
  { id: "fin-casa", name: "Casa", emoji: "⌂", kind: "expense" },
  { id: "fin-servicios", name: "Servicios", emoji: "≡", kind: "expense" },
  { id: "fin-salud", name: "Salud", emoji: "✚", kind: "expense" },
  { id: "fin-ocio", name: "Ocio", emoji: "✺", kind: "expense" },
  { id: "fin-mascotas", name: "Mascotas", emoji: "❂", kind: "expense" },
  { id: "fin-trabajo", name: "Trabajo", emoji: "✦", kind: "expense" },
  { id: "fin-otros-e", name: "Otros", emoji: "·", kind: "expense" },
  { id: "fin-sueldo", name: "Sueldo", emoji: "▲", kind: "income" },
  { id: "fin-freelance", name: "Freelance", emoji: "◇", kind: "income" },
  { id: "fin-otros-i", name: "Otros", emoji: "·", kind: "income" },
];

/** Hábitos que ofrece el onboarding (SPEC §3.3). No inventar otros. */
export const SEED_HABITS: Array<Omit<habitsRepo.HabitDraft, "effectiveFrom">> = [
  {
    id: "hab-leer",
    name: "Leer",
    emoji: "✧",
    polarity: "build",
    schedule: { type: "perWeek", times: 1 },
    measure: { kind: "duration", targetMin: 10 },
    difficulty: 1,
    routineId: "rou-noche",
    tone: "violet",
  },
  {
    id: "hab-ejercicio",
    name: "Ejercitarme",
    emoji: "✦",
    polarity: "build",
    schedule: { type: "perWeek", times: 3 },
    measure: { kind: "check" },
    difficulty: 3,
    routineId: "rou-tarde",
    tone: "lime",
    reminders: [
      { id: "rem-ejercicio", time: "18:00", days: [1, 2, 3, 4, 5, 6, 7], onlyIfBehind: true },
    ],
  },
  {
    id: "hab-perros",
    name: "Pasear a mis perros",
    emoji: "❂",
    polarity: "build",
    schedule: { type: "daily" },
    measure: { kind: "check" },
    difficulty: 1,
    routineId: "rou-tarde",
    tone: "cyan",
  },
  {
    id: "hab-fumar",
    name: "Fumar",
    emoji: "✖",
    polarity: "quit",
    schedule: { type: "daily" },
    measure: { kind: "count", target: 0, unit: "cigarrillos" },
    difficulty: 3,
    routineId: null,
    tone: "pink",
  },
];

/** Recompensa vinculada al hábito malo (SPEC §6). */
export const SEED_REWARD: rewardsRepo.RewardDraft = {
  id: "rew-cigarrillo",
  name: "Cigarrillo",
  emoji: "✖",
  unitLabel: "cigarrillo",
  linkedHabitId: "hab-fumar",
  tiers: [
    { minWeekPercent: 70, units: 1 },
    { minWeekPercent: 90, units: 2 },
  ],
  maxStock: 6,
};

/* -------------------------------------------------------------------------- */
/* Siembra                                                                      */
/* -------------------------------------------------------------------------- */

export type SeedOptions = {
  timezone: string;
  /** Hábitos semilla a crear (ids de `SEED_HABITS`); por defecto, todos. */
  habitIds?: readonly string[];
  /** Fecha de inicio de los hábitos; por defecto, hoy. */
  startDate?: LogicalDate;
  withReward?: boolean;
};

/**
 * Crea lo mínimo para que la app funcione.
 *
 * Idempotente de verdad: la marca de "ya sembrado" es `META_KEYS.seededAt`, no
 * la mera existencia de los ajustes, y cada registro se salta si ya está. Así
 * una siembra interrumpida a medias (una recarga, un cierre de la pestaña) se
 * completa en el siguiente arranque en vez de quedarse coja (D-051).
 */
export async function seedIfEmpty(
  options: SeedOptions,
  context?: RepoContext,
): Promise<{ seeded: boolean; settings: Settings }> {
  const database = context?.database ?? defaultDb();
  const seededAt = await getMeta<number | null>(database, META_KEYS.seededAt, null);
  const existing = await settingsRepo.read(context);
  if (seededAt !== null && existing) return { seeded: false, settings: existing };

  const settings = await settingsRepo.ensure(options.timezone, context);
  const timeSettings: TimeSettings = {
    timezone: settings.timezone,
    dayStartHour: settings.dayStartHour,
  };
  const start =
    options.startDate ?? logicalDate(context?.now ?? Date.now(), timeSettings.timezone, timeSettings.dayStartHour);

  // `has` evita duplicar lo que ya exista de un intento anterior.
  const has = async (table: "categories" | "routines" | "finance_categories" | "habits" | "rewards", id: string) =>
    (await database.table(table).get(id)) !== undefined;

  for (const category of SEED_CATEGORIES) {
    if (!(await has("categories", category.id))) await categoriesRepo.add(category, context);
  }
  for (const routine of SEED_ROUTINES) {
    if (!(await has("routines", routine.id))) await routinesRepo.add(routine, context);
  }
  for (const category of SEED_FINANCE_CATEGORIES) {
    if (!(await has("finance_categories", category.id))) {
      await financeRepo.addCategory(category, context);
    }
  }

  const wanted = options.habitIds ?? SEED_HABITS.map((habit) => habit.id!);
  for (const draft of SEED_HABITS) {
    if (!wanted.includes(draft.id!)) continue;
    if (await has("habits", draft.id!)) continue;
    await habitsRepo.add({ ...draft, effectiveFrom: start }, context);
  }

  if (options.withReward !== false && wanted.includes("hab-fumar")) {
    if (!(await has("rewards", SEED_REWARD.id!))) await rewardsRepo.add(SEED_REWARD, context);
  }

  await setMeta(database, META_KEYS.seededAt, context?.now ?? Date.now());
  return { seeded: true, settings };
}

/* -------------------------------------------------------------------------- */
/* Fixture de desarrollo                                                        */
/* -------------------------------------------------------------------------- */

/** Generador determinista: el mismo `seed` da siempre la misma historia. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FixtureOptions = {
  /** Días lógicos de historia hacia atrás (incluido hoy). */
  days?: number;
  today: LogicalDate;
  settings: Settings;
  seed?: number;
  database?: FluxDatabase;
  now?: number;
};

/**
 * Historia de desarrollo: registros de hábitos, un par de caídas, tareas,
 * cuentas y movimientos. Todo con fechas lógicas, generado con el dominio.
 */
export async function seedDevFixture(options: FixtureOptions): Promise<{ days: number; logs: number }> {
  const database = options.database ?? defaultDb();
  const context: RepoContext = { database, now: options.now };
  const days = options.days ?? 120;
  const random = mulberry32(options.seed ?? 20261215);

  const start = addDays(options.today, -(days - 1));
  const habits = await habitsRepo.list(context);

  // Los hábitos empiezan al principio del historial, no hoy.
  for (const habit of habits) {
    await habitsRepo.moveStartDate(habit.id, start, context);
  }
  const dated = await habitsRepo.list(context);

  let logCount = 0;
  for (const date of eachDay(start, options.today)) {
    for (const habit of dated) {
      logCount += await seedHabitDay(habit, date, options.today, random, context);
    }
  }

  await seedTasks(options.today, random, context);
  await seedFinance(options.today, random, context);

  return { days, logs: logCount };
}

async function seedHabitDay(
  habit: Habit,
  date: LogicalDate,
  today: LogicalDate,
  random: () => number,
  context: RepoContext,
): Promise<number> {
  const version = versionAt(habit, date);
  if (!version) return 0;

  if (habit.polarity === "quit") {
    // Una caída de vez en cuando, más probable los viernes y sábados.
    const weekday = isoWeekday(date);
    const chance = weekday >= 5 ? 0.22 : 0.08;
    if (random() >= chance) return 0;
    const units = 1 + Math.floor(random() * 2);
    await logsRepo.registerFall(
      { habit, date, units, useReserve: false, source: "app" },
      today,
      context,
    );
    return 1;
  }

  const schedule = version.schedule;
  const due =
    schedule.type === "daily" ||
    (schedule.type === "weekdays" && schedule.days.includes(isoWeekday(date))) ||
    (schedule.type === "perWeek" && random() < schedule.times / 7);
  if (!due) return 0;
  if (random() > 0.82) return 0; // algunos días se fallan: el heatmap tiene relieve

  const value =
    version.measure.kind === "duration"
      ? Math.round(version.measure.targetMin * (0.6 + random() * 0.8))
      : version.measure.kind === "count"
        ? Math.max(1, Math.round(version.measure.target * (0.6 + random() * 0.8)))
        : 1;

  await logsRepo.add({ habitId: habit.id, date, value, source: "app" }, today, context);
  return 1;
}

const FIXTURE_TASKS: Array<{
  title: string;
  categoryId: string;
  offset: number;
  startTime?: string;
  estimateMin?: number;
  priority?: "low" | "medium" | "high";
  dueOffset?: number;
}> = [
  { title: "Revisar propuesta técnica", categoryId: "cat-prof", offset: 0, startTime: "09:30", estimateMin: 45, priority: "high" },
  { title: "Llamar a Ana", categoryId: "cat-rel", offset: 0, startTime: "15:00", estimateMin: 20, priority: "medium" },
  { title: "Comprar comida para los perros", categoryId: "cat-domest", offset: 1, estimateMin: 30 },
  { title: "Renovar el seguro", categoryId: "cat-domest", offset: 3, dueOffset: 5, priority: "high" },
  { title: "Ver la serie pendiente", categoryId: "cat-ocio", offset: 2 },
  { title: "Analítica de sangre", categoryId: "cat-salud", offset: -2, dueOffset: -1, priority: "medium" },
  { title: "Ordenar el escritorio", categoryId: "cat-domest", offset: -1 },
];

async function seedTasks(
  today: LogicalDate,
  random: () => number,
  context: RepoContext,
): Promise<void> {
  for (const draft of FIXTURE_TASKS) {
    const task = await tasksRepo.add(
      {
        title: draft.title,
        categoryId: draft.categoryId,
        scheduledDate: addDays(today, draft.offset),
        startTime: draft.startTime ?? null,
        estimateMin: draft.estimateMin ?? null,
        dueDate: draft.dueOffset === undefined ? null : addDays(today, draft.dueOffset),
        priority: draft.priority ?? "low",
      },
      context,
    );
    if (draft.offset < 0 && random() < 0.5) {
      await tasksRepo.complete(task.id, context);
    }
  }

  await tasksRepo.add(
    {
      title: "Preparar la mudanza",
      categoryId: "cat-domest",
      scheduledDate: addDays(today, 4),
      subtasks: [
        { id: uuidv7((context.now ?? Date.now()) + 1), title: "Conseguir cajas", done: true, order: 0 },
        { id: uuidv7((context.now ?? Date.now()) + 2), title: "Reservar el camión", done: false, order: 1 },
      ],
    },
    context,
  );
}

async function seedFinance(
  today: LogicalDate,
  random: () => number,
  context: RepoContext,
): Promise<void> {
  const efectivo = await financeRepo.addAccount(
    { id: "acc-efectivo", name: "Efectivo", kind: "cash", emoji: "◉", initialBalance: 25000 },
    context,
  );
  const banco = await financeRepo.addAccount(
    { id: "acc-banco", name: "Banco", kind: "bank", emoji: "▦", initialBalance: 480000 },
    context,
  );

  const expenses = ["fin-comida", "fin-transporte", "fin-ocio", "fin-mascotas", "fin-servicios"];
  for (let offset = -45; offset <= 0; offset += 1) {
    const date = addDays(today, offset);
    if (random() < 0.45) continue;
    await financeRepo.addTransaction(
      {
        type: "expense",
        accountId: random() < 0.6 ? efectivo.id : banco.id,
        amount: 500 + Math.round(random() * 9500),
        categoryId: expenses[Math.floor(random() * expenses.length)]!,
        date,
      },
      context,
    );
  }

  for (const offset of [-30, -1]) {
    await financeRepo.addTransaction(
      {
        type: "income",
        accountId: banco.id,
        amount: 520000,
        categoryId: "fin-sueldo",
        date: addDays(today, offset),
        description: "Sueldo",
      },
      context,
    );
  }

  await financeRepo.addTransaction(
    {
      type: "transfer",
      accountId: banco.id,
      toAccountId: efectivo.id,
      amount: 40000,
      date: addDays(today, -7),
      description: "Retiro",
    },
    context,
  );
}
