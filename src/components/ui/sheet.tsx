import { Drawer } from "vaul";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Visible bajo el título; también sirve de descripción accesible. */
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Hoja inferior: el patrón de edición de toda la app.
 * Arrastrable, con asa, y siempre con un título que la describa.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Drawer.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col",
            "rounded-t-2xl border border-white/8 bg-card",
            "pb-[max(1.25rem,env(safe-area-inset-bottom))]",
            className,
          )}
        >
          <Drawer.Handle className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-white/20" />
          <div className="px-5 pt-4">
            <Drawer.Title className="text-sm font-semibold tracking-tight text-foreground">
              {title}
            </Drawer.Title>
            <Drawer.Description
              className={cn("mt-1 text-xs text-muted-foreground", !description && "sr-only")}
            >
              {description ?? title}
            </Drawer.Description>
          </div>
          <div className="flex-1 overflow-y-auto px-5 pb-4 pt-4">{children}</div>
          {footer && <div className="border-t border-white/8 px-5 pt-4">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
