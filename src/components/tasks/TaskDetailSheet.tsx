import { useState } from "react";

import { Button, Sheet, undoToast } from "@/components/ui";
import { startFocus } from "@/data/focusTimer";
import { tasksRepo } from "@/data/repos";
import type { Category, Task } from "@/domain/schemas";
import { sortSubtasks, subtaskProgress, suggestsCompletion } from "@/domain/tasks";
import { useTimeSettings } from "@/data/hooks";
import type { LogicalDate } from "@/domain/time";
import { formatLongDate, instantAt, timeOfDay } from "@/domain/time";

type Props = {
  task: Task;
  today: LogicalDate;
  categories: Category[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const PRIORITIES: Array<{ value: Task["priority"]; label: string }> = [
  { value: "low", label: "Baja" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
];

/** Detalle de la tarea: plazo, hora, estimación, subtareas y acciones. */
export function TaskDetailSheet({ task, today, categories, open, onOpenChange }: Props) {
  // Mientras no haya ajustes locales, la zona del dispositivo sirve igual.
  const timeSettings = useTimeSettings() ?? {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    dayStartHour: 4,
  };
  // El aviso cuelga del día de la tarea; sin día, de hoy.
  const reminderDate = task.scheduledDate ?? task.dueDate ?? today;
  const reminderTime = task.remindAt === null ? "" : timeOfDay(task.remindAt, timeSettings.timezone);

  const setReminder = (value: string) => {
    void tasksRepo.update(task.id, {
      remindAt: value ? instantAt(reminderDate, value, timeSettings) : null,
    });
  };

  const [subtaskTitle, setSubtaskTitle] = useState("");
  const progress = subtaskProgress(task);

  const close = () => onOpenChange(false);

  const toggleSubtask = async (subtaskId: string) => {
    const updated = await tasksRepo.toggleSubtask(task.id, subtaskId);
    if (updated && suggestsCompletion(updated)) {
      undoToast("Subtareas completas · ¿cierro la tarea?", async () => {
        await tasksRepo.complete(task.id);
      });
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={task.title}
      description={
        task.dueDate ? `Plazo: ${formatLongDate(task.dueDate)}` : "Sin plazo"
      }
      footer={
        <div className="flex gap-2">
          <Button
            size="block"
            variant="outline"
            onClick={() => {
              void tasksRepo.postpone(task.id, today).then((result) => {
                close();
                if (result) undoToast(result.warning ?? "Para mañana", async () => {
                  await tasksRepo.update(task.id, { scheduledDate: task.scheduledDate });
                });
              });
            }}
          >
            Mañana
          </Button>
          <Button
            size="block"
            variant="accent"
            onClick={() => {
              void tasksRepo.complete(task.id).then(() => {
                close();
                undoToast("Tarea completada", async () => {
                  await tasksRepo.reopen(task.id);
                });
              });
            }}
          >
            Completar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void tasksRepo.start(task.id).then(() => {
                void startFocus({
                  target: { kind: "task", taskId: task.id },
                  durationMin: task.estimateMin ?? 25,
                  title: task.title,
                });
                close();
              });
            }}
          >
            Empezar{task.estimateMin ? ` · ${task.estimateMin} min` : ""}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void tasksRepo.discard(task.id).then(() => {
                close();
                undoToast("Tarea descartada", async () => {
                  await tasksRepo.reopen(task.id);
                });
              });
            }}
          >
            Descartar
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Para el día
            </span>
            <input
              type="date"
              value={task.scheduledDate ?? ""}
              onChange={(event) =>
                void tasksRepo.update(task.id, {
                  scheduledDate: (event.target.value || null) as LogicalDate | null,
                })
              }
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Plazo
            </span>
            <input
              type="date"
              value={task.dueDate ?? ""}
              onChange={(event) =>
                void tasksRepo.update(task.id, {
                  dueDate: (event.target.value || null) as LogicalDate | null,
                })
              }
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Hora
            </span>
            <input
              type="time"
              value={task.startTime ?? ""}
              onChange={(event) =>
                void tasksRepo.update(task.id, { startTime: event.target.value || null })
              }
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Estimación (min)
            </span>
            <input
              inputMode="numeric"
              value={task.estimateMin ?? ""}
              onChange={(event) => {
                const parsed = Number(event.target.value.replace(/\D/gu, ""));
                void tasksRepo.update(task.id, {
                  estimateMin: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                });
              }}
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="col-span-2 block">
            <span className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground">
              Recordatorio
            </span>
            <input
              type="time"
              aria-label="Hora del recordatorio"
              value={reminderTime}
              onChange={(event) => setReminder(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-2 text-xs text-foreground"
            />
            <span className="mt-2 block text-[11px] text-muted-foreground">
              {task.remindAt === null
                ? "Sin aviso."
                : `Te aviso el ${formatLongDate(reminderDate)} con "Hecha" y "Mañana".`}
            </span>
          </label>
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Prioridad
          </p>
          <div className="flex gap-1.5">
            {PRIORITIES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={task.priority === option.value}
                onClick={() => void tasksRepo.update(task.id, { priority: option.value })}
                className={`min-h-11 flex-1 rounded-lg border text-xs transition ${
                  task.priority === option.value
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Categoría
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={task.categoryId === null}
              onClick={() => void tasksRepo.update(task.id, { categoryId: null })}
              className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                task.categoryId === null
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-white/10 text-foreground/70"
              }`}
            >
              Sin categoría
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={task.categoryId === category.id}
                onClick={() => void tasksRepo.update(task.id, { categoryId: category.id })}
                className={`min-h-11 rounded-lg border px-3 text-xs transition ${
                  task.categoryId === category.id
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-white/10 text-foreground/70"
                }`}
              >
                {category.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Subtareas {progress.total > 0 && `· ${progress.done}/${progress.total}`}
          </p>
          <ul className="flex flex-col gap-1.5">
            {sortSubtasks(task.subtasks).map((subtask) => (
              <li key={subtask.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleSubtask(subtask.id)}
                  aria-pressed={subtask.done}
                  aria-label={`${subtask.done ? "Desmarcar" : "Marcar"} ${subtask.title}`}
                  className={`grid size-11 shrink-0 place-items-center rounded-lg border ${
                    subtask.done
                      ? "border-accent bg-accent/80 text-accent-foreground"
                      : "border-white/15 text-transparent"
                  }`}
                >
                  ✓
                </button>
                <span
                  className={`min-w-0 flex-1 truncate text-xs ${
                    subtask.done ? "text-foreground/50 line-through" : "text-foreground/85"
                  }`}
                >
                  {subtask.title}
                </span>
                <button
                  type="button"
                  onClick={() => void tasksRepo.removeSubtask(task.id, subtask.id)}
                  aria-label={`Quitar ${subtask.title}`}
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/50"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-2 flex gap-2">
            <input
              value={subtaskTitle}
              onChange={(event) => setSubtaskTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || subtaskTitle.trim() === "") return;
                void tasksRepo.addSubtask(task.id, subtaskTitle.trim());
                setSubtaskTitle("");
              }}
              placeholder="Nueva subtarea"
              aria-label="Nueva subtarea"
              className="min-h-11 flex-1 rounded-lg border border-white/10 bg-transparent px-3 text-xs text-foreground placeholder:text-muted-foreground"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={subtaskTitle.trim() === ""}
              onClick={() => {
                void tasksRepo.addSubtask(task.id, subtaskTitle.trim());
                setSubtaskTitle("");
              }}
            >
              Añadir
            </Button>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            void tasksRepo.remove(task.id).then(() => {
              close();
              undoToast("Tarea eliminada", async () => {
                await tasksRepo.undoRemove(task.id);
              });
            });
          }}
        >
          Eliminar tarea
        </Button>
      </div>
    </Sheet>
  );
}
