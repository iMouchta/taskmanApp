import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Category, Task } from "@/domain/schemas";
import { asLogicalDate } from "@/domain/time";

import type { FluxServerDb } from "../db";
import { schema } from "../db";
import { currentRev, exportAll, handleSync, importAll, readChanges } from "../sync";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

const T0 = Date.UTC(2026, 11, 2, 15, 0, 0);

let database: FluxServerDb;

function category(overrides: Partial<Category> = {}): Category {
  return {
    id: "cat-1",
    name: "Salud",
    emoji: "✚",
    tone: "cyan",
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Limpiar",
    description: null,
    status: "pending",
    priority: "low",
    categoryId: null,
    scheduledDate: asLogicalDate("2026-12-02"),
    startTime: null,
    estimateMin: null,
    dueDate: null,
    dueTime: null,
    subtasks: [],
    remindAt: null,
    completedAt: null,
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  testEnv();
  database = freshServerDatabase();
});

afterEach(() => {
  closeServerDatabase(database);
});

describe("POST /api/sync (ARCHITECTURE §5.2)", () => {
  it("aplica los cambios nuevos y les asigna rev creciente", () => {
    const response = handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [
        { table: "categories", record: category() },
        { table: "tasks", record: task() },
      ],
    });

    expect(response.applied).toEqual([
      { table: "categories", id: "cat-1", rev: 1 },
      { table: "tasks", id: "task-1", rev: 2 },
    ]);
    expect(response.newRev).toBe(2);
    expect(response.hasMore).toBe(false);
    // Lo recién aplicado vuelve, para que el cliente conozca su rev.
    expect(response.changes.map((change) => change.rev)).toEqual([1, 2]);
  });

  it("rechaza lo que no valida, sin tocar el resto", () => {
    const response = handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [
        { table: "categories", record: { id: "roto" } },
        { table: "categories", record: category({ id: "cat-ok" }) },
      ],
    });

    expect(response.rejected).toHaveLength(1);
    expect(response.rejected[0]?.id).toBe("roto");
    expect(response.applied).toHaveLength(1);
    expect(currentRev(database)).toBe(1);
  });

  it("LWW: gana el `updatedAt` mayor y el empate lo gana el servidor", () => {
    handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [{ table: "categories", record: category({ name: "Servidor", updatedAt: T0 + 10 }) }],
    });

    const older = handleSync(database, {
      clientId: "c2",
      since: 0,
      changes: [{ table: "categories", record: category({ name: "Viejo", updatedAt: T0 + 5 }) }],
    });
    expect(older.applied).toHaveLength(0);
    expect(stored(database, "cat-1").name).toBe("Servidor");

    const tie = handleSync(database, {
      clientId: "c2",
      since: 0,
      changes: [{ table: "categories", record: category({ name: "Empate", updatedAt: T0 + 10 }) }],
    });
    expect(tie.applied).toHaveLength(0);
    expect(stored(database, "cat-1").name).toBe("Servidor");

    const newer = handleSync(database, {
      clientId: "c2",
      since: 0,
      changes: [{ table: "categories", record: category({ name: "Nuevo", updatedAt: T0 + 20 }) }],
    });
    expect(newer.applied).toHaveLength(1);
    expect(stored(database, "cat-1").name).toBe("Nuevo");
  });

  it("solo devuelve lo que tiene rev mayor que `since`", () => {
    handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [{ table: "categories", record: category() }],
    });
    const second = handleSync(database, {
      clientId: "c1",
      since: 1,
      changes: [{ table: "tasks", record: task() }],
    });

    expect(second.changes).toHaveLength(1);
    expect(second.changes[0]?.table).toBe("tasks");
  });

  it("pagina con hasMore y deja el cursor en lo entregado", () => {
    handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: Array.from({ length: 5 }, (_, index) => ({
        table: "categories" as const,
        record: category({ id: `cat-${index}` }),
      })),
    });

    const page = readChanges(database, 0, 2);
    expect(page.changes).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    expect(page.newRev).toBe(2);

    const last = readChanges(database, 4, 2);
    expect(last.hasMore).toBe(false);
    expect(last.newRev).toBe(5);
  });

  it("el borrado lógico viaja como un cambio más", () => {
    handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [{ table: "categories", record: category() }],
    });
    handleSync(database, {
      clientId: "c1",
      since: 1,
      changes: [
        { table: "categories", record: category({ deletedAt: T0 + 50, updatedAt: T0 + 50 }) },
      ],
    });

    const row = database
      .select()
      .from(schema.syncTables.categories)
      .all()
      .find((entry) => entry.id === "cat-1");
    expect(row?.deletedAt).toBe(T0 + 50);
  });

  it("exporta e importa reemplazando todo", () => {
    handleSync(database, {
      clientId: "c1",
      since: 0,
      changes: [
        { table: "categories", record: category() },
        { table: "tasks", record: task() },
      ],
    });

    const dump = exportAll(database);
    expect(dump.categories).toHaveLength(1);
    expect(dump.tasks).toHaveLength(1);

    const result = importAll(
      database,
      { categories: [category({ id: "cat-nueva" }), { id: "mala" }], tasks: [] },
      T0,
    );

    expect(result.imported).toBe(1);
    expect(result.rejected).toBe(1);
    expect(exportAll(database).tasks).toHaveLength(0);
    expect(exportAll(database).categories).toHaveLength(1);
    // La importación avanza rev para que el cliente se la traiga.
    expect(result.newRev).toBeGreaterThan(2);
  });
});

function stored(database: FluxServerDb, id: string): Category {
  const row = database
    .select()
    .from(schema.syncTables.categories)
    .all()
    .find((entry) => entry.id === id);
  return row!.record as Category;
}
