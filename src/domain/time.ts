/**
 * Tiempo — SPEC §2.
 *
 * Único lugar del proyecto donde se construyen y formatean fechas lógicas.
 * Todo es puro: el "ahora" siempre entra como parámetro.
 *
 * - Fecha lógica: string `YYYY-MM-DD` (tipo `LogicalDate`), se compara como string.
 * - Instante: epoch ms (UTC).
 * - Hora del día: `HH:MM` en la zona de `settings.timezone`.
 */
import { TZDate } from "@date-fns/tz";

export type LogicalDate = string & { readonly __brand: "LogicalDate" };

/** Lunes = 1 … domingo = 7 (ISO-8601). */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Lo mínimo de `Settings` que necesita el cálculo de fechas lógicas. */
export type TimeSettings = {
  timezone: string;
  dayStartHour: number;
};

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

const LOGICAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Valida y convierte un string a `LogicalDate`. Lanza si no tiene el formato. */
export function asLogicalDate(value: string): LogicalDate {
  if (!isLogicalDate(value)) {
    throw new Error(`Fecha lógica inválida: ${value}`);
  }
  return value;
}

export function isLogicalDate(value: string): value is LogicalDate {
  if (!LOGICAL_DATE_RE.test(value)) return false;
  const { year, month, day } = splitLogicalDate(value as LogicalDate);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function isTimeOfDay(value: string): boolean {
  return TIME_RE.test(value);
}

/** Minutos desde medianoche de una hora `HH:MM`. */
export function minutesOfDay(time: string): number {
  const match = TIME_RE.exec(time);
  if (!match) throw new Error(`Hora inválida: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** `HH:MM` a partir de minutos desde medianoche (se envuelve en 24 h). */
export function timeOfDayFromMinutes(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(wrapped / 60))}:${pad2(wrapped % 60)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function splitLogicalDate(date: LogicalDate): { year: number; month: number; day: number } {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

/**
 * Representa una fecha lógica como `Date` en UTC a medianoche.
 * Solo para aritmética de calendario interna; nunca se expone ni se formatea sin `timeZone: "UTC"`.
 */
function toUtcDate(date: LogicalDate): Date {
  const { year, month, day } = splitLogicalDate(date);
  return new Date(Date.UTC(year, month - 1, day));
}

function fromUtcDate(date: Date): LogicalDate {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate(),
  )}` as LogicalDate;
}

function logicalDateFromParts(year: number, month: number, day: number): LogicalDate {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}` as LogicalDate;
}

/**
 * Fecha lógica de un instante (SPEC §2.2): fecha local en `tz` de `instant − dayStartHour horas`.
 *
 * Con corte 4: sábado 02:10 → viernes · sábado 03:59 → viernes · sábado 04:00 → sábado.
 */
export function logicalDate(instant: number, tz: string, dayStartHour: number): LogicalDate {
  const shifted = new TZDate(instant - dayStartHour * HOUR_MS, tz);
  return logicalDateFromParts(shifted.getFullYear(), shifted.getMonth() + 1, shifted.getDate());
}

/** Fecha lógica de hoy. */
export function today(now: number, settings: TimeSettings): LogicalDate {
  return logicalDate(now, settings.timezone, settings.dayStartHour);
}

/**
 * Instante de una hora de pared concreta en una zona.
 *
 * Ojo: `new TZDate(string, tz)` interpreta el string en la zona **del sistema**,
 * no en `tz`. Para ir de hora local a instante hay que usar `TZDate.tz` con las
 * partes de la fecha.
 */
function instantOfWallClock(date: LogicalDate, hours: number, minutes: number, tz: string): number {
  const { year, month, day } = splitLogicalDate(date);
  return TZDate.tz(tz, year, month - 1, day, hours, minutes, 0, 0).getTime();
}

/** Instante en que empieza la fecha lógica `date` (su hora de corte en `tz`). */
export function startOfLogicalDay(date: LogicalDate, settings: TimeSettings): number {
  return instantOfWallClock(date, settings.dayStartHour, 0, settings.timezone);
}

/** Instante en que termina la fecha lógica `date` (exclusivo: el corte del día siguiente). */
export function endOfLogicalDay(date: LogicalDate, settings: TimeSettings): number {
  return startOfLogicalDay(addDays(date, 1), settings);
}

/**
 * Instante correspondiente a una hora de reloj (`HH:MM`) dentro de una fecha lógica.
 *
 * Las horas menores a `dayStartHour` pertenecen al día de calendario siguiente
 * (con corte 4, "02:00" del día lógico del viernes ocurre el sábado de madrugada).
 */
export function instantAt(date: LogicalDate, time: string, settings: TimeSettings): number {
  const minutes = minutesOfDay(time);
  const calendarDate = minutes < settings.dayStartHour * 60 ? addDays(date, 1) : date;
  return instantOfWallClock(
    calendarDate,
    Math.floor(minutes / 60),
    minutes % 60,
    settings.timezone,
  );
}

/** Hora de reloj (`HH:MM`) de un instante, en la zona indicada. */
export function timeOfDay(instant: number, tz: string): string {
  const d = new TZDate(instant, tz);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function addDays(date: LogicalDate, days: number): LogicalDate {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtcDate(d);
}

/** Días completos entre dos fechas lógicas (`to − from`). */
export function diffDays(from: LogicalDate, to: LogicalDate): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / DAY_MS);
}

export function compareLogicalDates(a: LogicalDate, b: LogicalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minLogicalDate(a: LogicalDate, b: LogicalDate): LogicalDate {
  return a <= b ? a : b;
}

export function maxLogicalDate(a: LogicalDate, b: LogicalDate): LogicalDate {
  return a >= b ? a : b;
}

export function isBefore(a: LogicalDate, b: LogicalDate): boolean {
  return a < b;
}

export function isAfter(a: LogicalDate, b: LogicalDate): boolean {
  return a > b;
}

export function isSameOrBefore(a: LogicalDate, b: LogicalDate): boolean {
  return a <= b;
}

export function isSameOrAfter(a: LogicalDate, b: LogicalDate): boolean {
  return a >= b;
}

/** Fechas lógicas de `from` a `to`, ambas inclusive. */
export function eachDay(from: LogicalDate, to: LogicalDate): LogicalDate[] {
  const out: LogicalDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Lunes = 1 … domingo = 7. */
export function isoWeekday(date: LogicalDate): IsoWeekday {
  const jsDay = toUtcDate(date).getUTCDay(); // 0 = domingo
  return (jsDay === 0 ? 7 : jsDay) as IsoWeekday;
}

/** Lunes de la semana (lunes–domingo) a la que pertenece `date`. */
export function startOfWeek(date: LogicalDate): LogicalDate {
  return addDays(date, -(isoWeekday(date) - 1));
}

export function endOfWeek(date: LogicalDate): LogicalDate {
  return addDays(startOfWeek(date), 6);
}

/** Identificador ISO de la semana: `YYYY-Www` (SPEC §2.4). */
export function weekId(date: LogicalDate): string {
  const thursday = addDays(startOfWeek(date), 3); // el jueves define el año ISO
  const { year } = splitLogicalDate(thursday);
  const firstThursday = addDays(startOfWeek(logicalDateFromParts(year, 1, 4)), 3);
  const week = Math.round(diffDays(firstThursday, thursday) / 7) + 1;
  return `${year}-W${pad2(week)}`;
}

export function weekRange(id: string): { start: LogicalDate; end: LogicalDate } {
  const match = /^(\d{4})-W(\d{2})$/.exec(id);
  if (!match) throw new Error(`Semana inválida: ${id}`);
  const year = Number(match[1]);
  const week = Number(match[2]);
  const firstMonday = startOfWeek(logicalDateFromParts(year, 1, 4));
  const start = addDays(firstMonday, (week - 1) * 7);
  return { start, end: addDays(start, 6) };
}

export function weekRangeOf(date: LogicalDate): { start: LogicalDate; end: LogicalDate } {
  const start = startOfWeek(date);
  return { start, end: addDays(start, 6) };
}

/** Semana anterior a la de `date`. */
export function previousWeekId(date: LogicalDate): string {
  return weekId(addDays(startOfWeek(date), -7));
}

/** `YYYY-MM` de la fecha lógica. */
export function monthId(date: LogicalDate): string {
  return date.slice(0, 7);
}

export function monthRange(id: string): { start: LogicalDate; end: LogicalDate } {
  const match = /^(\d{4})-(\d{2})$/.exec(id);
  if (!match) throw new Error(`Mes inválido: ${id}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error(`Mes inválido: ${id}`);
  return {
    start: logicalDateFromParts(year, month, 1),
    end: logicalDateFromParts(year, month, daysInMonth(year, month)),
  };
}

export function monthRangeOf(date: LogicalDate): { start: LogicalDate; end: LogicalDate } {
  return monthRange(monthId(date));
}

/**
 * Formatea una fecha lógica para mostrarla (es-ES), sin pasar por la zona del
 * dispositivo: siempre `timeZone: "UTC"` (SPEC §2.3).
 */
export function formatLogicalDate(
  date: LogicalDate,
  options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" },
): string {
  return toUtcDate(date).toLocaleDateString("es-ES", { ...options, timeZone: "UTC" });
}

/** "viernes 4 de diciembre" */
export function formatLongDate(date: LogicalDate): string {
  return formatLogicalDate(date, { weekday: "long", day: "numeric", month: "long" });
}

/** "4 dic" */
export function formatShortDate(date: LogicalDate): string {
  return formatLogicalDate(date, { day: "numeric", month: "short" });
}

/** "lun" … "dom" */
export function formatWeekday(date: LogicalDate): string {
  return formatLogicalDate(date, { weekday: "short" });
}

/** "diciembre de 2026" */
export function formatMonth(id: string): string {
  const { start } = monthRange(id);
  return formatLogicalDate(start, { month: "long", year: "numeric" });
}

/** "Semana 49" */
export function formatWeek(id: string): string {
  const match = /^(\d{4})-W(\d{2})$/.exec(id);
  if (!match) throw new Error(`Semana inválida: ${id}`);
  return `Semana ${Number(match[2])}`;
}

/**
 * Regla única para editar el pasado (SPEC §3.2): se puede editar cualquier día
 * pasado o el de hoy, nunca el futuro.
 */
export function canEditDate(date: LogicalDate, todayDate: LogicalDate): boolean {
  return date <= todayDate;
}

/**
 * ¿Estamos en la madrugada, después de medianoche pero antes del corte?
 * La cabecera de Hoy lo señala con "aún cuenta como ayer" (SPEC §11.1).
 */
export function isBeforeDayStart(now: number, settings: TimeSettings): boolean {
  const d = new TZDate(now, settings.timezone);
  return d.getHours() < settings.dayStartHour;
}

/** Días que quedan de la semana contando hoy (lunes = 7 … domingo = 1). */
export function daysLeftInWeek(date: LogicalDate): number {
  return 8 - isoWeekday(date);
}
