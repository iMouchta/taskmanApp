/**
 * Exportar CSV (SPEC §12): registros de hábitos, tareas y movimientos.
 *
 * El armado del texto es puro y está testeado; la lectura de la base queda en
 * funciones aparte para que el test no necesite IndexedDB.
 */
import { formatAmountPlain } from "@/domain/money";
import type {
  Account,
  FinanceCategory,
  Habit,
  HabitLog,
  Task,
  Transaction,
} from "@/domain/schemas";

import { db } from "./db";

export type CsvKind = "habit-logs" | "tasks" | "transactions";

/** Una celda: comillas dobles solo cuando hacen falta, como manda el RFC 4180. */
export function csvCell(value: string | number | null): string {
  if (value === null) return "";
  const text = String(value);
  if (!/[",;\n\r]/u.test(text)) return text;
  return `"${text.replace(/"/gu, '""')}"`;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null>>): string {
  // Separador `;`: es lo que espera un Excel en español, y los importes llevan coma.
  const lines = [headers.map(csvCell).join(";")];
  for (const row of rows) lines.push(row.map(csvCell).join(";"));
  // BOM (U+FEFF) para que Excel reconozca el UTF-8 y no rompa las tildes.
  const bom = String.fromCharCode(0xfeff);
  return `${bom}${lines.join("\r\n")}\r\n`;
}

export function habitLogsCsv(logs: HabitLog[], habits: Habit[]): string {
  const name = new Map(habits.map((habit) => [habit.id, habit.name]));
  const rows = [...logs]
    .sort((a, b) => (a.date === b.date ? a.occurredAt - b.occurredAt : a.date < b.date ? -1 : 1))
    .map((log) => [
      log.date,
      name.get(log.habitId) ?? log.habitId,
      log.value,
      log.coveredUnits,
      log.source,
      new Date(log.occurredAt).toISOString(),
    ]);

  return toCsv(["fecha", "habito", "valor", "cubiertas", "origen", "registrado"], rows);
}

export function tasksCsv(tasks: Task[]): string {
  const rows = [...tasks]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((task) => [
      task.title,
      task.status,
      task.priority,
      task.scheduledDate,
      task.dueDate,
      task.estimateMin,
      task.completedAt === null ? null : new Date(task.completedAt).toISOString(),
    ]);

  return toCsv(
    ["titulo", "estado", "prioridad", "para_el_dia", "plazo", "estimacion_min", "completada"],
    rows,
  );
}

export function transactionsCsv(
  transactions: Transaction[],
  accounts: Account[],
  categories: FinanceCategory[],
): string {
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const categoryName = new Map(categories.map((category) => [category.id, category.name]));

  const rows = [...transactions]
    .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
    .map((transaction) => [
      transaction.date,
      transaction.type,
      // El importe va con coma decimal, sin símbolo: es un CSV, no un recibo.
      formatAmountPlain(transaction.amount),
      accountName.get(transaction.accountId) ?? transaction.accountId,
      transaction.toAccountId ? (accountName.get(transaction.toAccountId) ?? "") : null,
      transaction.categoryId ? (categoryName.get(transaction.categoryId) ?? "") : null,
      transaction.description,
    ]);

  return toCsv(
    ["fecha", "tipo", "importe", "cuenta", "cuenta_destino", "categoria", "nota"],
    rows,
  );
}

const alive = <T extends { deletedAt: number | null }>(rows: T[]): T[] =>
  rows.filter((row) => row.deletedAt === null);

/** Arma el CSV pedido leyendo la base local. */
export async function buildCsv(kind: CsvKind): Promise<string> {
  const database = db();

  if (kind === "habit-logs") {
    return habitLogsCsv(
      alive(await database.habit_logs.toArray()),
      alive(await database.habits.toArray()),
    );
  }
  if (kind === "tasks") {
    return tasksCsv(alive(await database.tasks.toArray()));
  }
  return transactionsCsv(
    alive(await database.transactions.toArray()),
    alive(await database.accounts.toArray()),
    alive(await database.finance_categories.toArray()),
  );
}

export const CSV_LABELS: Record<CsvKind, string> = {
  "habit-logs": "Registros",
  tasks: "Tareas",
  transactions: "Movimientos",
};
