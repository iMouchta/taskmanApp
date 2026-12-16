import { useRef, useState } from "react";

import { tasksRepo } from "@/data/repos";
import { isOverdue, subtaskProgress } from "@/domain/tasks";
import type { Category, Task } from "@/domain/schemas";
import type { LogicalDate } from "@/domain/time";
import { cn } from "@/lib/utils";

import { undoToast } from "@/components/ui";

type Props = {
  task: Task;
  today: LogicalDate;
  nowTime: string | null;
  category: Category | null;
  onOpen: () => void;
};

/** 30 % del ancho o un gesto rápido confirma (SPEC §11.7, mismos umbrales). */
const RATIO = 0.3;
const SPEED = 0.5;

const PRIORITY_MARK: Record<Task["priority"], string> = {
  low: "",
  medium: "!!",
  high: "!!!",
};

/**
 * Fila de tarea con deslizamiento: → completar, ← mañana. Cada gesto tiene su
 * botón en la hoja de detalle, y toda acción se puede deshacer.
 */
export function TaskRow({ task, today, nowTime, category, onOpen }: Props) {
  const [offset, setOffset] = useState(0);
  const [leaving, setLeaving] = useState<"right" | "left" | null>(null);
  const start = useRef<{ x: number; time: number } | null>(null);
  const width = useRef(320);

  const overdue = isOverdue(task, today, nowTime);
  const progress = subtaskProgress(task);

  const complete = async () => {
    const updated = await tasksRepo.complete(task.id);
    if (!updated) return;
    undoToast("Tarea completada", async () => {
      await tasksRepo.reopen(task.id);
    });
  };

  const postpone = async () => {
    const previous = task.scheduledDate;
    const result = await tasksRepo.postpone(task.id, today);
    if (!result) return;
    undoToast(result.warning ?? "Para mañana", async () => {
      await tasksRepo.update(task.id, { scheduledDate: previous });
    });
  };

  const release = (deltaX: number, elapsed: number) => {
    const speed = Math.abs(deltaX) / Math.max(1, elapsed);
    const passed = Math.abs(deltaX) > width.current * RATIO || speed > SPEED;

    if (!passed) {
      setOffset(0);
      return;
    }

    navigator.vibrate?.(10);
    const direction = deltaX > 0 ? "right" : "left";
    setLeaving(direction);
    setOffset(0);
    void (direction === "right" ? complete() : postpone());
  };

  return (
    <li
      data-swipe={leaving ?? undefined}
      className="relative overflow-hidden rounded-lg border border-white/8 bg-white/[0.02]"
    >
      <div
        className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-4 text-[10px] uppercase tracking-widest text-accent"
        aria-hidden="true"
        style={{ opacity: offset > 20 ? Math.min(1, offset / 120) : 0 }}
      >
        Completar
      </div>
      <div
        className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-[10px] uppercase tracking-widest text-muted-foreground"
        aria-hidden="true"
        style={{ opacity: offset < -20 ? Math.min(1, -offset / 120) : 0 }}
      >
        Mañana
      </div>

      <div
        style={{ transform: `translateX(${offset}px)` }}
        className={cn("bg-card", offset === 0 && "motion-safe:transition-transform")}
        onPointerDown={(event) => {
          width.current = event.currentTarget.getBoundingClientRect().width;
          start.current = { x: event.clientX, time: event.timeStamp };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          setOffset(event.clientX - start.current.x);
        }}
        onPointerUp={(event) => {
          if (!start.current) return;
          const deltaX = event.clientX - start.current.x;
          const elapsed = event.timeStamp - start.current.time;
          start.current = null;
          release(deltaX, elapsed);
        }}
        onPointerCancel={() => {
          start.current = null;
          setOffset(0);
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (Math.abs(offset) < 4) onOpen();
          }}
          className="flex w-full items-center gap-3 px-3 py-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm text-foreground/90">{task.title}</span>
              {PRIORITY_MARK[task.priority] && (
                <span className="shrink-0 text-[10px] text-accent">
                  {PRIORITY_MARK[task.priority]}
                </span>
              )}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              {task.startTime && <span className="tabular-nums">{task.startTime}</span>}
              {task.estimateMin !== null && <span>{task.estimateMin} min</span>}
              {progress.total > 0 && (
                <span>
                  {progress.done}/{progress.total}
                </span>
              )}
              {category && <span>{category.name}</span>}
              {overdue && (
                <span className="uppercase tracking-widest text-destructive">Vencida</span>
              )}
            </span>
          </span>
          {task.status === "in_progress" && (
            <span className="shrink-0 text-[10px] uppercase tracking-widest text-accent">
              en curso
            </span>
          )}
        </button>
      </div>
    </li>
  );
}
