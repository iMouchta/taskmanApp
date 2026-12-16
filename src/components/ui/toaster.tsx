import { Toaster as Sonner, toast } from "sonner";

/** Avisos breves, siempre con deshacer en las acciones destructivas. */
export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      duration={5000}
      mobileOffset={{ bottom: "6.5rem" }}
      offset={{ bottom: "6.5rem" }}
      toastOptions={{
        classNames: {
          toast: "!bg-card !border !border-white/10 !text-foreground !rounded-lg !font-sans",
          description: "!text-muted-foreground",
          actionButton: "!bg-primary !text-primary-foreground !rounded-md",
        },
      }}
    />
  );
}

/** Aviso con "Deshacer" durante 5 s (CLAUDE.md: todo gesto destructivo se deshace). */
export function undoToast(message: string, onUndo: () => void | Promise<void>): void {
  toast(message, {
    action: {
      label: "Deshacer",
      onClick: () => void onUndo(),
    },
  });
}

export { toast };
