import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { asLogicalDate, instantAt, type LogicalDate } from "@/domain/time";

import type { FluxServerDb } from "../db";
import { schema } from "../db";
import { applyNotificationAction } from "../notificationActions";
import { resetPush, type Sender } from "../push";
import { tick } from "../scheduler";
import { handleSync } from "../sync";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

const TZ = "America/La_Paz"; // UTC-4 todo el año: la aritmética es directa
const SETTINGS = { timezone: TZ, dayStartHour: 4 };
const T0 = Date.UTC(2026, 10, 1, 12, 0, 0);

let database: FluxServerDb;
/** Lo que habría recibido el teléfono en cada envío. */
let delivered: Array<{ title: string; body: string; tag: string }>;

const sender: Sender = (_subscription, payload) => {
  delivered.push(JSON.parse(payload) as { title: string; body: string; tag: string });
  return Promise.resolve({ statusCode: 201 });
};

function push(changes: Parameters<typeof handleSync>[1]["changes"]): void {
  handleSync(database, { clientId: "c1", since: 0, changes });
}

/** Instante de una hora local de un día lógico. */
function at(date: string, time: string): number {
  return instantAt(asLogicalDate(date), time, SETTINGS);
}

function settingsRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "settings",
    displayName: "Yo",
    timezone: TZ,
    dayStartHour: 4,
    blockBounds: { afternoon: "12:00", night: "19:00" },
    restDaysPerMonth: 4,
    globalStreakThreshold: 70,
    currency: "BOB",
    notifications: {
      dailySummary: { enabled: true, time: "21:30" },
      morningSummary: { enabled: false, time: "08:00" },
      weeklyPreview: { enabled: true, time: "20:00" },
      weeklyClose: { enabled: true, time: "08:00" },
      monthly: { enabled: true, time: "09:00" },
      quietHours: { start: "23:00", end: "07:00" },
    },
    onboardingDoneAt: T0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

function habitRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "hab-ejercicio",
    name: "Ejercitarme",
    emoji: "✦",
    polarity: "build",
    categoryId: null,
    routineId: null,
    order: 0,
    tone: "cyan",
    versions: [
      {
        effectiveFrom: "2026-11-01",
        schedule: { type: "daily" },
        measure: { kind: "check" },
        difficulty: 1,
      },
    ],
    reminders: [{ id: "r1", time: "18:00", days: [1, 2, 3, 4, 5, 6, 7], onlyIfBehind: false }],
    archivedAt: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

function logRecord(date: string, habitId = "hab-ejercicio") {
  return {
    table: "habit_logs" as const,
    record: {
      id: `log-${habitId}-${date}`,
      habitId,
      date,
      value: 1,
      coveredUnits: 0,
      source: "app",
      occurredAt: at(date, "10:00"),
      createdAt: T0,
      updatedAt: T0,
      deletedAt: null,
    },
  };
}

function subscribe(): void {
  database
    .insert(schema.pushSubscriptions)
    .values({ endpoint: "https://push.test/1", p256dh: "k", auth: "a", createdAt: T0 })
    .run();
}

/** Recorre un rango de días minuto a minuto, como haría el bucle real. */
async function run(from: string, to: string, options: { step?: number } = {}): Promise<string[]> {
  const step = options.step ?? 60_000;
  const start = at(from, "04:00");
  const end = at(to, "03:59");
  const keys: string[] = [];

  for (let now = start; now <= end; now += step) {
    const result = await tick(database, { now, sender });
    keys.push(...result.sent);
  }
  return keys;
}

beforeEach(() => {
  testEnv();
  resetPush();
  delivered = [];
  database = freshServerDatabase();
  subscribe();
});

afterEach(() => {
  closeServerDatabase(database);
});

describe("scheduler · recorrido de una semana (PLAN fase 8)", () => {
  // Siete días minuto a minuto son ~10 000 ticks: necesita más de los 5 s por defecto.
  it("envía exactamente lo que toca y nada dos veces", { timeout: 60_000 }, async () => {
    push([
      { table: "settings", record: settingsRecord() },
      { table: "habits", record: habitRecord() },
      // Día de descanso el miércoles: ese día no se recuerda nada.
      {
        table: "rest_days",
        record: {
          id: "rest-1",
          date: "2026-12-09",
          reason: null,
          createdAt: T0,
          updatedAt: T0,
          deletedAt: null,
        },
      },
      // El martes el hábito ya está hecho antes de la hora del aviso.
      logRecord("2026-12-08"),
    ]);

    // Lunes 7 a domingo 13 de diciembre de 2026.
    const sent = await run("2026-12-07", "2026-12-13");

    const habitKeys = sent.filter((key) => key.startsWith("habit:"));
    expect(habitKeys).toEqual([
      "habit:hab-ejercicio:2026-12-07:18:00",
      // 08: ya cumplido · 09: día de descanso
      "habit:hab-ejercicio:2026-12-10:18:00",
      "habit:hab-ejercicio:2026-12-11:18:00",
      "habit:hab-ejercicio:2026-12-12:18:00",
      "habit:hab-ejercicio:2026-12-13:18:00",
    ]);

    // Un resumen diario por día, la previa solo el domingo y el cierre solo el lunes.
    expect(sent.filter((key) => key.startsWith("summary:daily:"))).toHaveLength(7);
    expect(sent.filter((key) => key.startsWith("summary:weeklyPreview:"))).toEqual([
      "summary:weeklyPreview:2026-12-13",
    ]);
    expect(sent.filter((key) => key.startsWith("summary:weeklyClose:"))).toEqual([
      "summary:weeklyClose:2026-12-07",
    ]);
    expect(sent.filter((key) => key.startsWith("summary:monthly:"))).toHaveLength(0);

    // Nada repetido y un envío real por clave.
    expect(new Set(sent).size).toBe(sent.length);
    expect(delivered).toHaveLength(sent.length);
  });

  it("el resumen mensual sale el día 1 y solo ese día", { timeout: 30_000 }, async () => {
    push([{ table: "settings", record: settingsRecord() }]);

    const sent = await run("2026-12-31", "2027-01-02");
    expect(sent.filter((key) => key.startsWith("summary:monthly:"))).toEqual([
      "summary:monthly:2027-01-01",
    ]);
  });

  it("no envía dentro de las horas de silencio", { timeout: 30_000 }, async () => {
    push([
      { table: "settings", record: settingsRecord() },
      {
        table: "habits",
        record: habitRecord({
          reminders: [{ id: "r1", time: "23:30", days: [1, 2, 3, 4, 5, 6, 7], onlyIfBehind: false }],
        }),
      },
    ]);

    const sent = await run("2026-12-07", "2026-12-08");
    expect(sent.filter((key) => key.startsWith("habit:"))).toEqual([]);
    expect(delivered.map((item) => item.tag)).not.toContain("habit-hab-ejercicio-2026-12-07");
  });

  it("tras un apagón solo recupera lo de los últimos 10 minutos", async () => {
    push([
      { table: "settings", record: settingsRecord() },
      { table: "habits", record: habitRecord() },
    ]);

    // El servidor vuelve a las 18:08: el aviso de las 18:00 todavía entra.
    const early = await tick(database, { now: at("2026-12-07", "18:08"), sender });
    expect(early.sent).toContain("habit:hab-ejercicio:2026-12-07:18:00");

    // Al día siguiente vuelve a las 18:20: ese ya se descarta.
    const late = await tick(database, { now: at("2026-12-08", "18:20"), sender });
    expect(late.sent).toEqual([]);
    expect(late.skipped).toContainEqual({
      key: "habit:hab-ejercicio:2026-12-08:18:00",
      reason: "too-late",
    });
  });

  it("onlyIfBehind calla cuando la meta semanal no está en riesgo", async () => {
    const perWeek = habitRecord({
      versions: [
        {
          effectiveFrom: "2026-11-01",
          schedule: { type: "perWeek", times: 3 },
          measure: { kind: "check" },
          difficulty: 1,
        },
      ],
      reminders: [{ id: "r1", time: "18:00", days: [1, 2, 3, 4, 5, 6, 7], onlyIfBehind: true }],
    });

    push([
      { table: "settings", record: settingsRecord() },
      { table: "habits", record: perWeek },
      // Lunes y martes cumplidos: el miércoles queda 1 y sobran 5 días.
      logRecord("2026-12-07"),
      logRecord("2026-12-08"),
    ]);

    const wednesday = await tick(database, { now: at("2026-12-09", "18:00"), sender });
    expect(wednesday.sent).toEqual([]);
    expect(wednesday.skipped).toContainEqual({
      key: "habit:hab-ejercicio:2026-12-09:18:00",
      reason: "not-behind",
    });

    // El sábado falta 1 y queda el fin de semana: ahí sí avisa.
    const saturday = await tick(database, { now: at("2026-12-12", "18:00"), sender });
    expect(saturday.sent).toEqual(["habit:hab-ejercicio:2026-12-12:18:00"]);
  });

  it("avisa de una tarea con recordatorio y la cierra desde la notificación", async () => {
    push([
      { table: "settings", record: settingsRecord() },
      {
        table: "tasks",
        record: {
          id: "task-1",
          title: "Llamar al dentista",
          description: null,
          categoryId: null,
          priority: "high",
          status: "pending",
          scheduledDate: "2026-12-07",
          dueDate: "2026-12-07",
          dueTime: null,
          startTime: null,
          estimateMin: null,
          remindAt: at("2026-12-07", "10:00"),
          subtasks: [],
          order: 0,
          completedAt: null,
          createdAt: T0,
          updatedAt: T0,
          deletedAt: null,
        },
      },
    ]);

    const result = await tick(database, { now: at("2026-12-07", "10:00"), sender });
    expect(result.sent).toContain(`task:task-1:${at("2026-12-07", "10:00")}`);
    expect(delivered.at(-1)?.title).toBe("Llamar al dentista");

    // "Hecha" desde el service worker: la escritura ocurre en el servidor.
    const action = applyNotificationAction(
      database,
      { action: "task-done", taskId: "task-1" },
      at("2026-12-07", "10:01"),
    );
    expect(action.ok).toBe(true);

    const stored = database.select().from(schema.syncTables.tasks).get()?.record as {
      status: string;
      remindAt: number | null;
    };
    expect(stored.status).toBe("completed");
    expect(stored.remindAt).toBeNull();
  });

  it('"Hecho" registra el hábito con origen notification y "En 1 h" reprograma una vez', async () => {
    push([
      { table: "settings", record: settingsRecord() },
      { table: "habits", record: habitRecord() },
    ]);

    const first = await tick(database, { now: at("2026-12-07", "18:00"), sender });
    expect(first.sent).toEqual(["habit:hab-ejercicio:2026-12-07:18:00"]);

    // Toque en "En 1 h".
    applyNotificationAction(
      database,
      {
        action: "snooze",
        habitId: "hab-ejercicio",
        payload: {
          title: "Ejercitarme",
          body: "¿Lo hacemos ahora?",
          tag: "habit-hab-ejercicio-2026-12-07",
          url: "/habitos/hab-ejercicio",
          actions: [
            { action: "done", title: "Hecho" },
            { action: "snooze", title: "En 1 h" },
          ],
          data: { habitId: "hab-ejercicio" },
        },
      },
      at("2026-12-07", "18:01"),
    );

    const later = await tick(database, { now: at("2026-12-07", "19:01"), sender });
    expect(later.sent).toHaveLength(1);
    // El aviso reprogramado ya no ofrece posponer otra vez.
    const resent = delivered.at(-1) as unknown as { actions: Array<{ action: string }> };
    expect(resent.actions.map((action) => action.action)).toEqual(["done"]);

    // Y el snooze se consume: no vuelve en el siguiente tick.
    const after = await tick(database, { now: at("2026-12-07", "19:02"), sender });
    expect(after.sent).toEqual([]);

    // "Hecho" deja el registro listo para que el cliente lo reciba por sync.
    applyNotificationAction(
      database,
      { action: "done", habitId: "hab-ejercicio" },
      at("2026-12-07", "19:10"),
    );
    const stored = database.select().from(schema.syncTables.habit_logs).get()?.record as {
      source: string;
      date: LogicalDate;
    };
    expect(stored.source).toBe("notification");
    expect(stored.date).toBe("2026-12-07");
  });

  it("sin suscripciones no falla: solo anota que no hubo a quién enviar", async () => {
    database.delete(schema.pushSubscriptions).run();
    push([
      { table: "settings", record: settingsRecord() },
      { table: "habits", record: habitRecord() },
    ]);

    const result = await tick(database, { now: at("2026-12-07", "18:00"), sender });
    expect(result.sent).toEqual(["habit:hab-ejercicio:2026-12-07:18:00"]);
    expect(delivered).toEqual([]);
  });
});
