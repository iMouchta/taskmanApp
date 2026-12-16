import { Button, Sheet } from "@/components/ui";

type Props = {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConvert: () => void;
};

/** "¿Se repite? Créalo como hábito" (SPEC §8). */
export function HabitSuggestionSheet({ title, open, onOpenChange, onConvert }: Props) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="¿Se repite?"
      description={title}
      footer={
        <div className="flex gap-2">
          <Button size="block" variant="ghost" onClick={() => onOpenChange(false)}>
            Dejarlo como tarea
          </Button>
          <Button size="block" variant="accent" onClick={onConvert}>
            Créalo como hábito
          </Button>
        </div>
      }
    >
      <p className="text-xs leading-relaxed text-foreground/80">
        Lo que se repite funciona mejor como hábito: suma al puntaje del día, lleva racha y aparece
        en Hoy sin que tengas que volver a escribirlo.
      </p>
    </Sheet>
  );
}
