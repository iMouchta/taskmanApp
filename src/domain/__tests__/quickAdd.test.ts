import { describe, expect, it } from "vitest";

import { parseQuickAdd } from "../quickAdd";
import type { Category } from "../schemas";
import { d, T0 } from "./fixtures";

const CATEGORIES: Category[] = [
  {
    id: "prof",
    name: "Profesional",
    emoji: "✦",
    tone: "cyan",
    order: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
  {
    id: "salud",
    name: "Salud",
    emoji: "✿",
    tone: "lime",
    order: 1,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
  {
    id: "domest",
    name: "Doméstica",
    emoji: "◆",
    tone: "amber",
    order: 2,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
  {
    id: "ocio",
    name: "Ocio",
    emoji: "✺",
    tone: "pink",
    order: 3,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
  {
    id: "rel",
    name: "Relaciones",
    emoji: "♡",
    tone: "violet",
    order: 4,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  },
];

// Miércoles 2026-12-02.
const TODAY = d("2026-12-02");

function parse(text: string) {
  return parseQuickAdd(text, { today: TODAY, categories: CATEGORIES });
}

describe("parseQuickAdd (SPEC §8.2)", () => {
  it("1 · texto sin tokens es solo título", () => {
    const result = parse("Comprar pan");
    expect(result.title).toBe("Comprar pan");
    expect(result.scheduledDate).toBeNull();
    expect(result.dueDate).toBeNull();
    expect(result.priority).toBe("low");
    expect(result.chips).toHaveLength(0);
  });

  it("2 · el ejemplo del SPEC: llamar a Ana mañana @15:00 !! #rel 20m", () => {
    const result = parse("llamar a Ana mañana @15:00 !! #rel 20m");
    expect(result.title).toBe("llamar a Ana");
    expect(result.scheduledDate).toBe("2026-12-03");
    expect(result.startTime).toBe("15:00");
    expect(result.priority).toBe("medium");
    expect(result.categoryId).toBe("rel");
    expect(result.estimateMin).toBe(20);
    expect(result.chips.map((chip) => chip.kind)).toEqual([
      "scheduledDate",
      "startTime",
      "priority",
      "category",
      "estimate",
    ]);
  });

  it("3 · el ejemplo del SPEC: deploy !vie !!!", () => {
    const result = parse("deploy !vie !!!");
    expect(result.title).toBe("deploy");
    expect(result.dueDate).toBe("2026-12-04"); // próximo viernes
    expect(result.priority).toBe("high");
    // Sin fecha programada explícita, se planifica para el día del plazo.
    expect(result.scheduledDate).toBe("2026-12-04");
  });

  it("4 · hoy", () => {
    const result = parse("Pagar luz hoy");
    expect(result.title).toBe("Pagar luz");
    expect(result.scheduledDate).toBe("2026-12-02");
  });

  it("5 · plazo:vie", () => {
    const result = parse("Informe plazo:vie");
    expect(result.dueDate).toBe("2026-12-04");
    expect(result.title).toBe("Informe");
  });

  it("6 · un día de la semana ya pasado salta a la semana siguiente", () => {
    // Hoy es miércoles: "lun" es el lunes que viene.
    const result = parse("Revisión lun");
    expect(result.scheduledDate).toBe("2026-12-07");
  });

  it("7 · el mismo día de la semana que hoy va a la semana siguiente", () => {
    const result = parse("Reunión mie");
    expect(result.scheduledDate).toBe("2026-12-09");
  });

  it("8 · 1h30 son 90 minutos", () => {
    expect(parse("Estudiar 1h30").estimateMin).toBe(90);
    expect(parse("Estudiar 1h").estimateMin).toBe(60);
    expect(parse("Estudiar 45m").estimateMin).toBe(45);
    expect(parse("Estudiar 90min").estimateMin).toBe(90);
  });

  it("9 · categoría por prefijo del nombre", () => {
    expect(parse("Test #prof").categoryId).toBe("prof");
    expect(parse("Test #sal").categoryId).toBe("salud");
    expect(parse("Test #Relaciones").categoryId).toBe("rel");
  });

  it("10 · una categoría desconocida se queda en el título", () => {
    const result = parse("Test #inexistente");
    expect(result.categoryId).toBeNull();
    expect(result.title).toBe("Test #inexistente");
    expect(result.unknownTokens).toEqual(["#inexistente"]);
  });

  it("11 · hora con un solo dígito se normaliza", () => {
    expect(parse("Cita @9:30").startTime).toBe("09:30");
  });

  it("12 · hora inválida se queda en el título", () => {
    const result = parse("Cita @25:00");
    expect(result.startTime).toBeNull();
    expect(result.title).toBe("Cita @25:00");
  });

  it("13 · combinación de fecha y plazo distintos", () => {
    const result = parse("Entregar hoy plazo:dom");
    expect(result.scheduledDate).toBe("2026-12-02");
    expect(result.dueDate).toBe("2026-12-06");
  });

  it("14 · texto vacío", () => {
    const result = parse("   ");
    expect(result.title).toBe("");
    expect(result.chips).toHaveLength(0);
  });

  it("15 · acentos y mayúsculas en los días", () => {
    expect(parse("Algo Miércoles").scheduledDate).toBe("2026-12-09");
    expect(parse("Algo SÁB").scheduledDate).toBe("2026-12-05");
  });

  it("16 · pasado mañana", () => {
    expect(parse("Algo pasado").scheduledDate).toBe("2026-12-04");
  });

  it("17 · varios tokens del mismo tipo: gana el último", () => {
    const result = parse("Algo hoy mañana");
    expect(result.scheduledDate).toBe("2026-12-03");
  });

  it("18 · las prioridades de un solo signo no son tokens", () => {
    const result = parse("Urgente! revisar");
    expect(result.priority).toBe("low");
    expect(result.title).toBe("Urgente! revisar");
  });

  it("19 · sin categorías configuradas, #algo queda en el título", () => {
    const result = parseQuickAdd("Comprar #casa", { today: TODAY });
    expect(result.categoryId).toBeNull();
    expect(result.title).toBe("Comprar #casa");
  });

  it("20 · los chips conservan el token original", () => {
    const result = parse("Algo MAÑANA");
    expect(result.chips[0]).toEqual({
      kind: "scheduledDate",
      label: "mañana",
      token: "MAÑANA",
    });
  });
});
