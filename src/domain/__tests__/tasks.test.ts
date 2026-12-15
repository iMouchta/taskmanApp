import { describe, expect, it } from "vitest";

import {
  complete,
  compareForToday,
  daysOverdue,
  discard,
  isOpen,
  isOverdue,
  postpone,
  reopen,
  start,
  subtaskProgress,
  suggestsCompletion,
  suggestsHabit,
  taskViews,
  toggleSubtask,
} from "../tasks";
import { d, T0, task } from "./fixtures";

const TODAY = d("2026-12-02");

describe("vencidas (SPEC §8.2)", () => {
  it("el plazo de ayer está vencido", () => {
    const t = task({ title: "Informe", dueDate: d("2026-12-01") });
    expect(isOverdue(t, TODAY)).toBe(true);
    expect(daysOverdue(t, TODAY)).toBe(1);
  });

  it("el plazo de hoy solo vence al pasar la hora", () => {
    const t = task({ title: "Informe", dueDate: TODAY, dueTime: "18:00" });
    expect(isOverdue(t, TODAY, "17:59")).toBe(false);
    expect(isOverdue(t, TODAY, "18:01")).toBe(true);
    expect(isOverdue(t, TODAY)).toBe(false); // sin hora de referencia
  });

  it("las cerradas nunca están vencidas", () => {
    const completada = task({ title: "X", dueDate: d("2026-11-01"), status: "completed" });
    const descartada = task({ title: "Y", dueDate: d("2026-11-01"), status: "discarded" });
    expect(isOverdue(completada, TODAY)).toBe(false);
    expect(isOverdue(descartada, TODAY)).toBe(false);
    expect(isOpen(completada)).toBe(false);
  });

  it("sin plazo no hay vencimiento", () => {
    expect(isOverdue(task({ title: "Z" }), TODAY)).toBe(false);
    expect(daysOverdue(task({ title: "Z" }), TODAY)).toBe(0);
  });
});

describe("vistas (SPEC §8.3)", () => {
  const vencida = task({ title: "Vencida", dueDate: d("2026-11-28") });
  const hoyProgramada = task({ title: "Hoy", scheduledDate: TODAY, startTime: "09:00" });
  const hoyPlazo = task({ title: "Plazo hoy", dueDate: TODAY });
  const proxima = task({ title: "Próxima", scheduledDate: d("2026-12-05") });
  const lejana = task({ title: "Lejana", scheduledDate: d("2027-01-15") });
  const bandeja = task({ title: "Bandeja" });
  const hecha = task({ title: "Hecha", status: "completed", completedAt: T0 });
  const all = [vencida, hoyProgramada, hoyPlazo, proxima, lejana, bandeja, hecha];

  it("reparte cada tarea en su vista", () => {
    const views = taskViews(all, TODAY);
    expect(views.today.map((t) => t.title)).toEqual(["Vencida", "Hoy", "Plazo hoy"]);
    expect(views.upcoming).toEqual([{ date: "2026-12-05", tasks: [proxima] }]);
    expect(views.later.map((t) => t.title)).toEqual(["Lejana"]);
    expect(views.inbox.map((t) => t.title)).toEqual(["Bandeja"]);
    expect(views.done.map((t) => t.title)).toEqual(["Hecha"]);
  });

  it("en Hoy van primero las vencidas y luego por hora", () => {
    const tarde = task({ title: "Tarde", scheduledDate: TODAY, startTime: "20:00" });
    const temprano = task({ title: "Temprano", scheduledDate: TODAY, startTime: "07:00" });
    const views = taskViews([tarde, temprano, vencida], TODAY);
    expect(views.today.map((t) => t.title)).toEqual(["Vencida", "Temprano", "Tarde"]);
  });

  it("a igual hora manda la prioridad", () => {
    const baja = task({ title: "Baja", scheduledDate: TODAY, priority: "low" });
    const alta = task({ title: "Alta", scheduledDate: TODAY, priority: "high" });
    expect(compareForToday(alta, baja, TODAY)).toBeLessThan(0);
  });

  it("las tareas borradas no aparecen", () => {
    const borrada = task({ title: "Borrada", scheduledDate: TODAY, deletedAt: 1 });
    const views = taskViews([borrada], TODAY);
    expect(views.today).toHaveLength(0);
  });
});

describe("acciones", () => {
  it("posponer programa para mañana", () => {
    const t = task({ title: "Algo", scheduledDate: TODAY });
    const result = postpone(t, TODAY, T0);
    expect(result.task.scheduledDate).toBe("2026-12-03");
    expect(result.warning).toBeNull();
  });

  it("SPEC §13.12 — posponer más allá del plazo avisa sin bloquear", () => {
    const t = task({ title: "Algo", scheduledDate: TODAY, dueDate: TODAY });
    const result = postpone(t, TODAY, T0);
    expect(result.task.scheduledDate).toBe("2026-12-03");
    expect(result.warning).toBe("Queda después del plazo");
  });

  it("posponer una tarea ya futura la mueve un día más", () => {
    const t = task({ title: "Algo", scheduledDate: d("2026-12-10") });
    expect(postpone(t, TODAY, T0).task.scheduledDate).toBe("2026-12-11");
  });

  it("completar, reabrir, descartar y empezar", () => {
    const t = task({ title: "Algo" });
    const done = complete(t, T0);
    expect(done).toMatchObject({ status: "completed", completedAt: T0 });
    expect(reopen(done, T0 + 1)).toMatchObject({ status: "pending", completedAt: null });
    expect(discard(t, T0)).toMatchObject({ status: "discarded" });
    expect(start(t, T0)).toMatchObject({ status: "in_progress" });
  });
});

describe("subtareas (SPEC §8.2)", () => {
  const withSubtasks = task({
    title: "Mudanza",
    subtasks: [
      { id: "s1", title: "Cajas", done: false, order: 0 },
      { id: "s2", title: "Camión", done: false, order: 1 },
    ],
  });

  it("alternar una subtarea", () => {
    const updated = toggleSubtask(withSubtasks, "s1", T0);
    expect(updated.subtasks[0]!.done).toBe(true);
    expect(subtaskProgress(updated)).toEqual({ done: 1, total: 2 });
  });

  it("completar todas solo sugiere, no completa", () => {
    const first = toggleSubtask(withSubtasks, "s1", T0);
    expect(suggestsCompletion(first)).toBe(false);
    const second = toggleSubtask(first, "s2", T0);
    expect(suggestsCompletion(second)).toBe(true);
    expect(second.status).toBe("pending");
  });

  it("sin subtareas no sugiere nada", () => {
    expect(suggestsCompletion(task({ title: "Simple" }))).toBe(false);
  });
});

describe("sugerir convertir en hábito (SPEC §8)", () => {
  const habitNames = ["Leer", "Ejercitarme", "Pasear a mis perros"];

  it("detecta un título que coincide con un hábito", () => {
    expect(suggestsHabit("Leer", habitNames)).toEqual({ suggest: true, matchedHabit: "Leer" });
    expect(suggestsHabit("leer 20 páginas", habitNames)).toMatchObject({ suggest: true });
  });

  it("detecta palabras de repetición", () => {
    expect(suggestsHabit("Tomar agua todos los días", [])).toMatchObject({
      suggest: true,
      matchedHabit: null,
    });
    expect(suggestsHabit("Revisar correo cada semana", [])).toMatchObject({ suggest: true });
  });

  it("no sugiere para tareas normales", () => {
    expect(suggestsHabit("Entrevista con el cliente", habitNames)).toEqual({
      suggest: false,
      matchedHabit: null,
    });
    expect(suggestsHabit("", habitNames)).toEqual({ suggest: false, matchedHabit: null });
  });
});
