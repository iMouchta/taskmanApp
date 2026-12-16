import { useMemo, useState } from "react";

import { Button } from "@/components/ui";
import { tasksRepo } from "@/data/repos";
import { parseQuickAdd } from "@/domain/quickAdd";
import type { Category, Habit } from "@/domain/schemas";
import { suggestsHabit } from "@/domain/tasks";
import type { LogicalDate } from "@/domain/time";

type Props = {
  today: LogicalDate;
  categories: Category[];
  habits: Habit[];
  /** Se llama con el título cuando conviene proponer un hábito. */
  onSuggestHabit: (title: string) => void;
  /** El atajo "Nueva tarea" del manifest abre la app aquí. */
  autoFocus?: boolean;
};

/** Prefijo solo donde la etiqueta del parser no se explica sola. */
const CHIP_PREFIX: Partial<Record<string, string>> = {
  scheduledDate: "para",
  category: "categoría",
  estimate: "dura",
  startTime: "a las",
};

/** Captura rápida con chips de los tokens reconocidos (SPEC §8.2). */
export function QuickAdd({ today, categories, habits, onSuggestHabit, autoFocus }: Props) {
  const [text, setText] = useState("");
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, categories }),
    [text, today, categories],
  );

  const save = async () => {
    if (parsed.title.trim() === "") return;
    const suggestion = suggestsHabit(
      parsed.title,
      habits.filter((candidate) => candidate.polarity === "build").map((candidate) => candidate.name),
    );

    await tasksRepo.add({
      title: parsed.title,
      scheduledDate: parsed.scheduledDate,
      dueDate: parsed.dueDate,
      priority: parsed.priority,
      categoryId: parsed.categoryId,
      estimateMin: parsed.estimateMin,
      startTime: parsed.startTime,
    });
    setText("");
    if (suggestion.suggest) onSuggestHabit(parsed.title);
  };

  return (
    <section>
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
          autoFocus={autoFocus}
          placeholder="Llamar al dentista mañana !vie 30m #sal"
          aria-label="Nueva tarea"
          className="min-h-11 flex-1 rounded-lg border border-white/10 bg-white/[0.02] px-3 text-sm text-foreground placeholder:text-muted-foreground"
        />
        <Button variant="accent" onClick={() => void save()} disabled={parsed.title.trim() === ""}>
          Añadir
        </Button>
      </div>

      {parsed.chips.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {parsed.chips.map((chip) => (
            <li
              key={`${chip.kind}-${chip.token}`}
              className="rounded-full border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] uppercase tracking-widest text-accent"
            >
              {CHIP_PREFIX[chip.kind] ? `${CHIP_PREFIX[chip.kind]} ` : ""}
              {chip.label}
            </li>
          ))}
        </ul>
      )}

      {parsed.unknownTokens.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Sin reconocer: {parsed.unknownTokens.join(", ")} · queda en el título.
        </p>
      )}
    </section>
  );
}
