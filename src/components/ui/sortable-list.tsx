import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

type Props<T> = {
  items: T[];
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  /** Recibe los ids en el orden nuevo. */
  onReorder: (ids: string[]) => void | Promise<void>;
  renderItem: (item: T) => ReactNode;
  className?: string;
  itemClassName?: string;
};

/**
 * Lista reordenable: se arrastra desde el asa y, como alternativa accesible,
 * cada fila tiene botones de subir y bajar (CLAUDE.md: todo gesto tiene botón).
 */
export function SortableList<T>({
  items,
  getKey,
  getLabel,
  onReorder,
  renderItem,
  className,
  itemClassName,
}: Props<T>) {
  // Altura de fila medida al empezar a arrastrar: vive en el estado, nunca en un
  // ref leído durante el render.
  const [drag, setDrag] = useState<{
    index: number;
    offset: number;
    rows: number;
    rowHeight: number;
  } | null>(null);

  const commit = (from: number, to: number) => {
    const target = Math.min(items.length - 1, Math.max(0, to));
    if (target === from) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved!);
    void onReorder(next.map(getKey));
  };

  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {items.map((item, index) => {
        const dragging = drag?.index === index;
        const shift = drag && !dragging ? shiftFor(index, drag.index, drag.rows) : 0;

        return (
          <li
            key={getKey(item)}
            style={{
              transform: dragging
                ? `translateY(${drag.offset}px)`
                : shift !== 0 && drag
                  ? `translateY(${shift * drag.rowHeight}px)`
                  : undefined,
              zIndex: dragging ? 2 : undefined,
              position: dragging ? "relative" : undefined,
            }}
            className={cn(
              "flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2",
              dragging && "border-accent/50 shadow-lg",
              !drag && "motion-safe:transition-transform",
              itemClassName,
            )}
          >
            <button
              type="button"
              aria-label={`Arrastrar ${getLabel(item)}`}
              onPointerDown={(event) => {
                const row = event.currentTarget.closest("li");
                const rowHeight = row ? row.getBoundingClientRect().height + 8 : 56;
                event.currentTarget.setPointerCapture(event.pointerId);
                setDrag({ index, offset: 0, rows: 0, rowHeight });
              }}
              onPointerMove={(event) => {
                setDrag((previous) => {
                  if (!previous || previous.index !== index) return previous;
                  const offset = previous.offset + event.movementY;
                  return {
                    ...previous,
                    offset,
                    rows: Math.round(offset / previous.rowHeight),
                  };
                });
              }}
              onPointerUp={() => {
                setDrag((previous) => {
                  if (previous) commit(previous.index, previous.index + previous.rows);
                  return null;
                });
              }}
              onPointerCancel={() => setDrag(null)}
              className="grid size-11 shrink-0 cursor-grab place-items-center rounded-lg text-foreground/40 touch-none"
            >
              <span aria-hidden="true">⠿</span>
            </button>

            <div className="min-w-0 flex-1">{renderItem(item)}</div>

            <button
              type="button"
              onClick={() => commit(index, index - 1)}
              disabled={index === 0}
              aria-label={`Subir ${getLabel(item)}`}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/60 disabled:opacity-30"
            >
              <span aria-hidden="true">↑</span>
            </button>
            <button
              type="button"
              onClick={() => commit(index, index + 1)}
              disabled={index === items.length - 1}
              aria-label={`Bajar ${getLabel(item)}`}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground/60 disabled:opacity-30"
            >
              <span aria-hidden="true">↓</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Cuánto se corre una fila mientras otra se arrastra por encima o por debajo. */
function shiftFor(index: number, from: number, rows: number): number {
  const to = from + rows;
  if (rows > 0 && index > from && index <= to) return -1;
  if (rows < 0 && index < from && index >= to) return 1;
  return 0;
}
