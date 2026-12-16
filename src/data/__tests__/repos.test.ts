import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { asLogicalDate } from "@/domain/time";

import type { FluxDatabase } from "../db";
import { acknowledge, pending, pendingCount } from "../outbox";
import { categoriesRepo, habitsRepo, logsRepo, restDaysRepo, settingsRepo, tasksRepo } from "../repos";
import { closeDatabase, context, freshDatabase, T0, TZ } from "./helpers";

const d = asLogicalDate;
const TODAY = d("2026-12-02");

let database: FluxDatabase;

beforeEach(() => {
  database = freshDatabase();
});

afterEach(async () => {
  await closeDatabase(database);
});

describe("escritura y outbox (ARCHITECTURE §5.1)", () => {
  it("cada escritura deja su snapshot en el outbox", async () => {
    const ctx = context(database, T0);
    const category = await categoriesRepo.add({ name: "Casa", emoji: "⌂", tone: "amber" }, ctx);

    const queued = await pending(database);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      table: "categories",
      recordId: category.id,
      queuedAt: T0,
    });
    expect(queued[0]!.record).toMatchObject({ name: "Casa" });
  });

  it("dos cambios del mismo registro se coalescen en un solo envío", async () => {
    const ctx = context(database, T0);
    const category = await categoriesRepo.add({ name: "Casa", emoji: "⌂", tone: "amber" }, ctx);
    await categoriesRepo.update(category.id, { name: "Hogar" }, context(database, T0 + 1000));

    const queued = await pending(database);
    expect(queued).toHaveLength(1);
    expect(queued[0]!.record).toMatchObject({ name: "Hogar" });
    expect(queued[0]!.queuedAt).toBe(T0 + 1000);
  });

  it("si la escritura falla no queda nada encolado", async () => {
    const ctx = context(database, T0);
    await categoriesRepo.add({ id: "cat-1", name: "Casa", emoji: "⌂", tone: "amber" }, ctx);
    await database.outbox.clear();

    // Una transacción que falla a mitad no debe dejar el outbox sucio.
    await expect(
      database.transaction("rw", database.categories, database.outbox, async () => {
        await database.categories.put({
          ...(await database.categories.get("cat-1"))!,
          name: "Roto",
        });
        await database.outbox.add({
          table: "categories",
          recordId: "cat-1",
          record: {},
          queuedAt: T0,
        });
        throw new Error("fallo a mitad");
      }),
    ).rejects.toThrow("fallo a mitad");

    expect(await pendingCount(database)).toBe(0);
    expect((await database.categories.get("cat-1"))!.name).toBe("Casa");
  });

  it("acknowledge solo borra lo que no cambió después del envío", async () => {
    const ctx = context(database, T0);
    const a = await categoriesRepo.add({ name: "A", emoji: "a", tone: "cyan" }, ctx);
    const b = await categoriesRepo.add({ name: "B", emoji: "b", tone: "lime" }, ctx);

    const sent = await pending(database);
    // Mientras "viajaba", A se vuelve a tocar.
    await categoriesRepo.update(a.id, { name: "A2" }, context(database, T0 + 5000));

    const removed = await acknowledge(database, sent);
    expect(removed).toBe(1);

    const left = await pending(database);
    expect(left).toHaveLength(1);
    expect(left[0]!.recordId).toBe(a.id);
    expect(b.id).not.toBe(a.id);
  });
});

describe("soft delete (ARCHITECTURE §4.1)", () => {
  it("borrar marca `deletedAt` y lo saca de las lecturas, sin perder la fila", async () => {
    const ctx = context(database, T0);
    const category = await categoriesRepo.add({ name: "Casa", emoji: "⌂", tone: "amber" }, ctx);

    await categoriesRepo.remove(category.id, context(database, T0 + 1000));

    expect(await categoriesRepo.list(ctx)).toHaveLength(0);
    const row = await database.categories.get(category.id);
    expect(row?.deletedAt).toBe(T0 + 1000);
  });

  it("deshacer un borrado lo devuelve a la lista", async () => {
    const ctx = context(database, T0);
    const category = await categoriesRepo.add({ name: "Casa", emoji: "⌂", tone: "amber" }, ctx);
    await categoriesRepo.remove(category.id, ctx);
    await categoriesRepo.undoRemove(category.id, context(database, T0 + 2000));
    expect(await categoriesRepo.list(ctx)).toHaveLength(1);
  });
});

describe("ajustes", () => {
  it("se crean una sola vez y luego se actualizan", async () => {
    const ctx = context(database, T0);
    const first = await settingsRepo.ensure(TZ, ctx);
    const second = await settingsRepo.ensure(TZ, context(database, T0 + 1000));
    expect(second.createdAt).toBe(first.createdAt);
    expect(await database.settings.count()).toBe(1);

    await settingsRepo.update({ dayStartHour: 5 }, context(database, T0 + 2000));
    expect((await settingsRepo.read(ctx))!.dayStartHour).toBe(5);
  });

  it("las notificaciones se cambian por ranura", async () => {
    const ctx = context(database, T0);
    await settingsRepo.ensure(TZ, ctx);
    await settingsRepo.updateNotifications(
      { dailySummary: { enabled: false, time: "22:00" } },
      context(database, T0 + 1000),
    );
    const settings = (await settingsRepo.read(ctx))!;
    expect(settings.notifications.dailySummary).toEqual({ enabled: false, time: "22:00" });
    expect(settings.notifications.quietHours.start).toBe("23:00");
  });
});

describe("hábitos y versiones (SPEC §3.2)", () => {
  it("cambiar la frecuencia crea una versión nueva y conserva el pasado", async () => {
    const ctx = context(database, T0);
    const habit = await habitsRepo.add(
      {
        name: "Ejercitarme",
        emoji: "✦",
        polarity: "build",
        schedule: { type: "perWeek", times: 3 },
        measure: { kind: "check" },
        difficulty: 3,
        effectiveFrom: d("2026-11-01"),
      },
      ctx,
    );

    const updated = await habitsRepo.changeRules(
      habit.id,
      { schedule: { type: "perWeek", times: 2 } },
      TODAY,
      context(database, T0 + 1000),
    );

    expect(updated!.versions).toHaveLength(2);
    expect(updated!.versions.map((version) => version.effectiveFrom)).toEqual([
      "2026-11-01",
      "2026-12-02",
    ]);
  });

  it("'aplicar también al pasado' deja una sola versión desde el inicio", async () => {
    const ctx = context(database, T0);
    const habit = await habitsRepo.add(
      {
        name: "Leer",
        emoji: "✧",
        polarity: "build",
        schedule: { type: "daily" },
        measure: { kind: "duration", targetMin: 10 },
        difficulty: 1,
        effectiveFrom: d("2026-11-01"),
      },
      ctx,
    );
    await habitsRepo.changeRules(habit.id, { difficulty: 2 }, TODAY, ctx);

    const merged = await habitsRepo.changeRulesForAllTime(habit.id, { difficulty: 3 }, ctx);
    expect(merged!.versions).toHaveLength(1);
    expect(merged!.versions[0]).toMatchObject({ effectiveFrom: "2026-11-01", difficulty: 3 });
  });

  it("archivar guarda el instante y no borra la fila", async () => {
    const ctx = context(database, T0);
    const habit = await habitsRepo.add(
      {
        name: "Leer",
        emoji: "✧",
        polarity: "build",
        schedule: { type: "daily" },
        measure: { kind: "check" },
        difficulty: 1,
        effectiveFrom: d("2026-11-01"),
      },
      ctx,
    );
    const archived = await habitsRepo.archive(habit.id, context(database, T0 + 1000));
    expect(archived!.archivedAt).toBe(T0 + 1000);
    expect(await habitsRepo.list(ctx)).toHaveLength(1);
  });
});

describe("registros de hábitos (SPEC §3.2)", () => {
  async function buildHabit(ctx = context(database, T0)) {
    return habitsRepo.add(
      {
        id: "h-perros",
        name: "Pasear",
        emoji: "❂",
        polarity: "build",
        schedule: { type: "daily" },
        measure: { kind: "check" },
        difficulty: 1,
        effectiveFrom: d("2026-11-01"),
      },
      ctx,
    );
  }

  it("alternar un check crea y borra el registro del día", async () => {
    const ctx = context(database, T0);
    const habit = await buildHabit(ctx);

    const on = await logsRepo.toggle(habit, TODAY, TODAY, ctx);
    expect(on.done).toBe(true);
    expect(await logsRepo.forHabitOn(habit.id, TODAY, ctx)).toHaveLength(1);

    const off = await logsRepo.toggle(habit, TODAY, TODAY, context(database, T0 + 1000));
    expect(off.done).toBe(false);
    expect(await logsRepo.forHabitOn(habit.id, TODAY, ctx)).toHaveLength(0);
  });

  it("no acepta registros en días futuros", async () => {
    const ctx = context(database, T0);
    const habit = await buildHabit(ctx);
    await expect(
      logsRepo.add({ habitId: habit.id, date: d("2026-12-03") }, TODAY, ctx),
    ).rejects.toThrow(logsRepo.FutureDateError);
    expect(await database.habit_logs.count()).toBe(0);
  });

  it("varios registros de duración suman y avisan al cumplir", async () => {
    const ctx = context(database, T0);
    const habit = await habitsRepo.add(
      {
        id: "h-leer",
        name: "Leer",
        emoji: "✧",
        polarity: "build",
        schedule: { type: "daily" },
        measure: { kind: "duration", targetMin: 10 },
        difficulty: 1,
        effectiveFrom: d("2026-11-01"),
      },
      ctx,
    );

    const first = await logsRepo.addAmount(habit, TODAY, 6, TODAY, ctx);
    expect(first.fulfilled).toBe(false);
    const second = await logsRepo.addAmount(habit, TODAY, 4, TODAY, context(database, T0 + 1000));
    expect(second.fulfilled).toBe(true);
  });
});

describe("días de descanso (SPEC §5.2)", () => {
  it("respeta el cupo mensual y deja deshacer", async () => {
    const ctx = context(database, T0);
    for (const day of ["2026-12-01", "2026-12-05", "2026-12-12", "2026-12-19"]) {
      expect((await restDaysRepo.mark(d(day), 4, ctx)).ok).toBe(true);
    }

    const extra = await restDaysRepo.mark(d("2026-12-26"), 4, ctx);
    expect(extra).toEqual({ ok: false, reason: "quota-exhausted" });

    await restDaysRepo.unmark(d("2026-12-01"), context(database, T0 + 1000));
    expect((await restDaysRepo.mark(d("2026-12-26"), 4, ctx)).ok).toBe(true);
  });

  it("el cupo es por mes, no por ventana de 30 días", async () => {
    const ctx = context(database, T0);
    for (const day of ["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"]) {
      await restDaysRepo.mark(d(day), 4, ctx);
    }
    expect((await restDaysRepo.mark(d("2027-01-02"), 4, ctx)).ok).toBe(true);
  });

  it("marcar dos veces el mismo día no duplica", async () => {
    const ctx = context(database, T0);
    await restDaysRepo.mark(TODAY, 4, ctx);
    expect(await restDaysRepo.mark(TODAY, 4, ctx)).toEqual({ ok: false, reason: "already-rest" });
  });
});

describe("tareas", () => {
  it("completar, reabrir y posponer pasan por el dominio", async () => {
    const ctx = context(database, T0);
    const task = await tasksRepo.add({ title: "Informe", scheduledDate: TODAY, dueDate: TODAY }, ctx);

    const done = await tasksRepo.complete(task.id, context(database, T0 + 1000));
    expect(done).toMatchObject({ status: "completed", completedAt: T0 + 1000 });

    await tasksRepo.reopen(task.id, context(database, T0 + 2000));
    const postponed = await tasksRepo.postpone(task.id, TODAY, context(database, T0 + 3000));
    expect(postponed!.task.scheduledDate).toBe("2026-12-03");
    expect(postponed!.warning).toBe("Queda después del plazo");
  });

  it("las subtareas se añaden, alternan y quitan", async () => {
    const ctx = context(database, T0);
    const task = await tasksRepo.add({ title: "Mudanza" }, ctx);
    const withOne = await tasksRepo.addSubtask(task.id, "Cajas", context(database, T0 + 1000));
    const subtaskId = withOne!.subtasks[0]!.id;

    const toggled = await tasksRepo.toggleSubtask(task.id, subtaskId, context(database, T0 + 2000));
    expect(toggled!.subtasks[0]!.done).toBe(true);

    const cleared = await tasksRepo.removeSubtask(task.id, subtaskId, context(database, T0 + 3000));
    expect(cleared!.subtasks).toHaveLength(0);
  });
});
