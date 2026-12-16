import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { replayLedger } from "@/domain/rewards";
import type { RewardLedgerEntry } from "@/domain/schemas";
import { asLogicalDate, weekId as weekIdOf } from "@/domain/time";

import type { FluxServerDb } from "../db";
import { schema } from "../db";
import { handleSync } from "../sync";
import { runServerWeeklyClose } from "../weeklyClose";
import { closeServerDatabase, freshServerDatabase, testEnv } from "./helpers";

const NOW = Date.UTC(2026, 11, 7, 15, 0, 0); // lunes 2026-12-07, 11:00 en La Paz
const T0 = Date.UTC(2026, 10, 1, 12, 0, 0);
const TZ = "America/La_Paz";
const LAST_WEEK = weekIdOf(asLogicalDate("2026-12-01"));

let database: FluxServerDb;

function push(changes: Array<{ table: Parameters<typeof handleSync>[1]["changes"][number]["table"]; record: unknown }>) {
  handleSync(database, { clientId: "c1", since: 0, changes });
}

function seed(): void {
  push([
    {
      table: "settings",
      record: {
        id: "settings",
        displayName: "Yo",
        timezone: TZ,
        dayStartHour: 4,
        blockBounds: { afternoon: "12:00", night: "19:00" },
        restDaysPerMonth: 2,
        globalStreakThreshold: 70,
        currency: "BOB",
        notifications: {
          dailySummary: { enabled: false, time: "21:00" },
          morningSummary: { enabled: false, time: "07:00" },
          weeklyPreview: { enabled: false, time: "20:00" },
          weeklyClose: { enabled: false, time: "09:00" },
          monthly: { enabled: false, time: "10:00" },
          quietHours: { start: "23:00", end: "07:00" },
        },
        onboardingDoneAt: T0,
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
      },
    },
    {
      table: "habits",
      record: {
        id: "hab-leer",
        name: "Leer",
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
        reminders: [],
        archivedAt: null,
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
      },
    },
    {
      table: "rewards",
      record: {
        id: "rew-1",
        name: "Cigarrillo",
        emoji: "◆",
        unitLabel: "cigarrillo",
        linkedHabitId: null,
        tiers: [
          { minWeekPercent: 70, units: 1 },
          { minWeekPercent: 90, units: 2 },
        ],
        maxStock: 6,
        active: true,
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
      },
    },
  ]);

  const dates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ];
  push(
    dates.map((date, index) => ({
      table: "habit_logs" as const,
      record: {
        id: `log-${index}`,
        habitId: "hab-leer",
        date,
        value: 1,
        coveredUnits: 0,
        source: "app",
        occurredAt: NOW - 1000,
        createdAt: T0,
        updatedAt: T0,
        deletedAt: null,
      },
    })),
  );
}

function ledger(): RewardLedgerEntry[] {
  return database
    .select()
    .from(schema.syncTables.reward_ledger)
    .all()
    .map((row) => row.record as RewardLedgerEntry);
}

beforeEach(() => {
  testEnv();
  database = freshServerDatabase();
  seed();
});

afterEach(() => {
  closeServerDatabase(database);
});

describe("cierre semanal del servidor (ARCHITECTURE §6.5)", () => {
  it("concede el tier de la semana terminada", () => {
    const closed = runServerWeeklyClose(database, NOW);

    expect(closed).toContain(LAST_WEEK);
    const entries = ledger();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "grant", weekId: LAST_WEEK, units: 2 });
    expect(replayLedger("rew-1", entries, { maxStock: 6 }).balance).toBe(2);
  });

  it("es idempotente: repetirlo no duplica el grant", () => {
    runServerWeeklyClose(database, NOW);
    runServerWeeklyClose(database, NOW);
    runServerWeeklyClose(database, NOW + 60_000);

    expect(ledger()).toHaveLength(1);
  });

  it("usa el mismo id determinista que el cliente, así que el sync no duplica", () => {
    runServerWeeklyClose(database, NOW);
    const [entry] = ledger();
    expect(entry?.id).toBe(`grant:rew-1:${LAST_WEEK}`);

    // El cliente envía su propio grant de esa semana: es el mismo registro.
    push([
      {
        table: "reward_ledger",
        record: { ...entry!, units: 2, updatedAt: NOW + 1000 },
      },
    ]);
    expect(ledger()).toHaveLength(1);
  });

  it("sin recompensas no hace nada", () => {
    const empty = freshServerDatabase();
    expect(runServerWeeklyClose(empty, NOW)).toEqual([]);
    closeServerDatabase(empty);
  });
});
