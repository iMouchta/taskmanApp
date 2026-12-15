import { TZDate } from "@date-fns/tz";
import { describe, expect, it } from "vitest";

import {
  addDays,
  asLogicalDate,
  canEditDate,
  daysLeftInWeek,
  diffDays,
  eachDay,
  endOfLogicalDay,
  formatLongDate,
  formatMonth,
  formatShortDate,
  formatWeek,
  formatWeekday,
  instantAt,
  isBeforeDayStart,
  isLogicalDate,
  isTimeOfDay,
  isoWeekday,
  logicalDate,
  minutesOfDay,
  monthId,
  monthRange,
  monthRangeOf,
  previousWeekId,
  startOfLogicalDay,
  startOfWeek,
  timeOfDay,
  timeOfDayFromMinutes,
  today,
  weekId,
  weekRange,
  weekRangeOf,
  type TimeSettings,
} from "../time";

const LA_PAZ: TimeSettings = { timezone: "America/La_Paz", dayStartHour: 4 }; // UTC−4, sin DST
const MADRID: TimeSettings = { timezone: "Europe/Madrid", dayStartHour: 4 };
const UTC_CUT_0: TimeSettings = { timezone: "UTC", dayStartHour: 0 };

/**
 * Instante de una hora de pared en una zona, para montar los casos.
 * `new TZDate(string, tz)` interpretaría el string en la zona del sistema, así que
 * se usan las partes con `TZDate.tz`.
 */
function at(wall: string, tz: string): number {
  const [datePart, timePart = "00:00:00"] = wall.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm, ss = 0] = timePart.split(":").map(Number);
  return TZDate.tz(tz, y, m - 1, d, hh, mm, ss, 0).getTime();
}

describe("logicalDate (SPEC §2.2)", () => {
  it("con corte 4, la madrugada cuenta para el día anterior", () => {
    expect(logicalDate(at("2026-12-05T01:59:00", "UTC"), "UTC", 4)).toBe("2026-12-04");
    expect(logicalDate(at("2026-12-05T03:59:00", "UTC"), "UTC", 4)).toBe("2026-12-04");
    expect(logicalDate(at("2026-12-05T04:00:00", "UTC"), "UTC", 4)).toBe("2026-12-05");
    expect(logicalDate(at("2026-12-05T23:59:00", "UTC"), "UTC", 4)).toBe("2026-12-05");
  });

  it("ejemplos del SPEC: sábado 02:10 / 03:59 / 04:00", () => {
    // 2026-12-05 es sábado
    expect(isoWeekday(asLogicalDate("2026-12-05"))).toBe(6);
    expect(logicalDate(at("2026-12-05T02:10:00", "America/La_Paz"), "America/La_Paz", 4)).toBe(
      "2026-12-04",
    );
    expect(logicalDate(at("2026-12-05T03:59:00", "America/La_Paz"), "America/La_Paz", 4)).toBe(
      "2026-12-04",
    );
    expect(logicalDate(at("2026-12-05T04:00:00", "America/La_Paz"), "America/La_Paz", 4)).toBe(
      "2026-12-05",
    );
  });

  it("con corte 0 se comporta como el día de calendario local", () => {
    expect(logicalDate(at("2026-12-05T00:00:00", "UTC"), "UTC", 0)).toBe("2026-12-05");
    expect(logicalDate(at("2026-12-05T23:59:59", "UTC"), "UTC", 0)).toBe("2026-12-05");
    expect(today(at("2026-12-05T03:00:00", "UTC"), UTC_CUT_0)).toBe("2026-12-05");
  });

  it("a las 21:00 en América/La_Paz (UTC−4) NO salta de día", () => {
    const instant = at("2026-12-05T21:00:00", "America/La_Paz");
    // El bug clásico: en UTC ya es el día siguiente.
    expect(new Date(instant).toISOString().slice(0, 10)).toBe("2026-12-06");
    expect(today(instant, LA_PAZ)).toBe("2026-12-05");
  });

  it("respeta el cambio de hora de Europe/Madrid", () => {
    // 2027-03-28: a las 02:00 el reloj salta a las 03:00.
    expect(today(at("2027-03-28T01:30:00", "Europe/Madrid"), MADRID)).toBe("2027-03-27");
    expect(today(at("2027-03-28T05:00:00", "Europe/Madrid"), MADRID)).toBe("2027-03-28");
    // 2027-10-31: a las 03:00 el reloj vuelve a las 02:00.
    expect(today(at("2027-10-31T02:30:00", "Europe/Madrid"), MADRID)).toBe("2027-10-30");
    expect(today(at("2027-10-31T12:00:00", "Europe/Madrid"), MADRID)).toBe("2027-10-31");
  });

  it("SPEC §13.3 — cambiar de zona no mueve la fecha de un registro ya guardado", () => {
    const instant = at("2026-12-05T21:00:00", "America/La_Paz");
    const stored = today(instant, LA_PAZ); // se guarda con la zona de entonces
    expect(stored).toBe("2026-12-05");
    // El mismo instante, leído desde otra zona, puede dar otra fecha lógica…
    const traveling = today(instant, { timezone: "Asia/Tokyo", dayStartHour: 4 });
    expect(traveling).toBe("2026-12-06");
    // …pero el registro conserva la fecha con la que se guardó.
    expect(stored).toBe("2026-12-05");
  });
});

describe("límites del día lógico", () => {
  it("startOfLogicalDay cae en la hora de corte local", () => {
    const start = startOfLogicalDay(asLogicalDate("2026-12-05"), LA_PAZ);
    expect(timeOfDay(start, LA_PAZ.timezone)).toBe("04:00");
    expect(today(start, LA_PAZ)).toBe("2026-12-05");
    expect(today(start - 1, LA_PAZ)).toBe("2026-12-04");
  });

  it("endOfLogicalDay es el inicio del día siguiente", () => {
    const date = asLogicalDate("2026-12-05");
    expect(endOfLogicalDay(date, LA_PAZ)).toBe(
      startOfLogicalDay(asLogicalDate("2026-12-06"), LA_PAZ),
    );
    expect(today(endOfLogicalDay(date, LA_PAZ) - 1, LA_PAZ)).toBe("2026-12-05");
  });

  it("instantAt ubica las horas de madrugada en el día de calendario siguiente", () => {
    const date = asLogicalDate("2026-12-05");
    const nightly = instantAt(date, "02:00", LA_PAZ);
    expect(today(nightly, LA_PAZ)).toBe("2026-12-05");
    expect(timeOfDay(nightly, LA_PAZ.timezone)).toBe("02:00");
    const evening = instantAt(date, "21:30", LA_PAZ);
    expect(today(evening, LA_PAZ)).toBe("2026-12-05");
    expect(evening).toBeLessThan(nightly);
  });

  it("isBeforeDayStart detecta la madrugada", () => {
    expect(isBeforeDayStart(at("2026-12-05T02:00:00", "America/La_Paz"), LA_PAZ)).toBe(true);
    expect(isBeforeDayStart(at("2026-12-05T04:00:00", "America/La_Paz"), LA_PAZ)).toBe(false);
    expect(isBeforeDayStart(at("2026-12-05T20:00:00", "America/La_Paz"), LA_PAZ)).toBe(false);
  });
});

describe("aritmética de fechas lógicas", () => {
  it("addDays cruza meses y años bisiestos", () => {
    expect(addDays(asLogicalDate("2026-12-31"), 1)).toBe("2027-01-01");
    expect(addDays(asLogicalDate("2027-01-01"), -1)).toBe("2026-12-31");
    expect(addDays(asLogicalDate("2028-02-28"), 1)).toBe("2028-02-29");
    expect(addDays(asLogicalDate("2027-02-28"), 1)).toBe("2027-03-01");
  });

  it("diffDays y eachDay", () => {
    expect(diffDays(asLogicalDate("2026-12-01"), asLogicalDate("2026-12-08"))).toBe(7);
    expect(diffDays(asLogicalDate("2026-12-08"), asLogicalDate("2026-12-01"))).toBe(-7);
    const days = eachDay(asLogicalDate("2026-12-01"), asLogicalDate("2026-12-03"));
    expect(days).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(eachDay(asLogicalDate("2026-12-03"), asLogicalDate("2026-12-01"))).toEqual([]);
  });

  it("valida el formato", () => {
    expect(isLogicalDate("2026-12-05")).toBe(true);
    expect(isLogicalDate("2026-13-05")).toBe(false);
    expect(isLogicalDate("2026-02-30")).toBe(false);
    expect(isLogicalDate("2028-02-29")).toBe(true);
    expect(isLogicalDate("5/12/2026")).toBe(false);
    expect(() => asLogicalDate("ayer")).toThrow();
  });
});

describe("semanas y meses (SPEC §2.4)", () => {
  it("isoWeekday: lunes 1 … domingo 7", () => {
    expect(isoWeekday(asLogicalDate("2026-11-30"))).toBe(1); // lunes
    expect(isoWeekday(asLogicalDate("2026-12-06"))).toBe(7); // domingo
  });

  it("la semana va de lunes a domingo", () => {
    const { start, end } = weekRangeOf(asLogicalDate("2026-12-05"));
    expect(start).toBe("2026-11-30");
    expect(end).toBe("2026-12-06");
    expect(startOfWeek(asLogicalDate("2026-11-30"))).toBe("2026-11-30");
  });

  it("weekId usa el año ISO y vuelve a su rango", () => {
    expect(weekId(asLogicalDate("2026-12-05"))).toBe("2026-W49");
    expect(weekRange("2026-W49")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    // 2027-01-01 es viernes: pertenece a la semana 53 del año ISO 2026.
    expect(weekId(asLogicalDate("2027-01-01"))).toBe("2026-W53");
    expect(weekId(asLogicalDate("2027-01-04"))).toBe("2027-W01");
    expect(weekRange("2027-W01").start).toBe("2027-01-04");
  });

  it("ida y vuelta de weekId para un año entero", () => {
    for (const date of eachDay(asLogicalDate("2026-01-01"), asLogicalDate("2026-12-31"))) {
      const id = weekId(date);
      const { start, end } = weekRange(id);
      expect(start <= date && date <= end).toBe(true);
    }
  });

  it("SPEC §13.2 — lunes 03:00 con corte 4 pertenece a la semana anterior", () => {
    const mondayEarly = at("2026-12-07T03:00:00", "America/La_Paz"); // lunes
    const date = today(mondayEarly, LA_PAZ);
    expect(date).toBe("2026-12-06"); // domingo
    expect(weekId(date)).toBe("2026-W49");
    // A las 04:00 ya es la semana nueva.
    const mondayCut = at("2026-12-07T04:00:00", "America/La_Paz");
    expect(weekId(today(mondayCut, LA_PAZ))).toBe("2026-W50");
    expect(previousWeekId(today(mondayCut, LA_PAZ))).toBe("2026-W49");
  });

  it("meses", () => {
    expect(monthId(asLogicalDate("2026-12-05"))).toBe("2026-12");
    expect(monthRange("2026-02")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthRange("2028-02").end).toBe("2028-02-29");
    expect(monthRangeOf(asLogicalDate("2026-12-05"))).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
    });
    expect(() => monthRange("2026-13")).toThrow();
  });

  it("daysLeftInWeek cuenta hoy", () => {
    expect(daysLeftInWeek(asLogicalDate("2026-11-30"))).toBe(7); // lunes
    expect(daysLeftInWeek(asLogicalDate("2026-12-06"))).toBe(1); // domingo
  });
});

describe("formateo", () => {
  it("formatea en español sin desplazar el día", () => {
    expect(formatLongDate(asLogicalDate("2026-12-04"))).toBe("viernes, 4 de diciembre");
    expect(formatShortDate(asLogicalDate("2026-12-04"))).toBe("4 dic");
    expect(formatWeekday(asLogicalDate("2026-11-30"))).toBe("lun");
    expect(formatMonth("2026-12")).toBe("diciembre de 2026");
    expect(formatWeek("2026-W49")).toBe("Semana 49");
  });

  it("horas del día", () => {
    expect(isTimeOfDay("09:05")).toBe(true);
    expect(isTimeOfDay("24:00")).toBe(false);
    expect(isTimeOfDay("9:5")).toBe(false);
    expect(minutesOfDay("21:30")).toBe(1290);
    expect(timeOfDayFromMinutes(1290)).toBe("21:30");
    expect(timeOfDayFromMinutes(-30)).toBe("23:30");
    expect(() => minutesOfDay("99:99")).toThrow();
  });
});

describe("canEditDate (SPEC §3.2)", () => {
  it("permite hoy y el pasado, nunca el futuro", () => {
    const todayDate = asLogicalDate("2026-12-05");
    expect(canEditDate(asLogicalDate("2026-12-04"), todayDate)).toBe(true);
    expect(canEditDate(todayDate, todayDate)).toBe(true);
    expect(canEditDate(asLogicalDate("2026-12-06"), todayDate)).toBe(false);
  });
});
