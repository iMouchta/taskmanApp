import { useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { settingsRepo } from "@/data/repos";
import type { NotificationSlot, Settings } from "@/domain/schemas";
import {
  currentStatus,
  disableNotifications,
  enableNotifications,
  sendTestNotification,
  type NotificationStatus,
} from "@/pwa/notifications";

const SLOTS: Array<{ key: keyof Settings["notifications"]; label: string; hint: string }> = [
  { key: "dailySummary", label: "Resumen del día", hint: "Cómo terminó el día" },
  { key: "morningSummary", label: "Buenos días", hint: "Qué toca hoy" },
  { key: "weeklyPreview", label: "Previa semanal", hint: "Domingo, cómo va la semana" },
  { key: "weeklyClose", label: "Cierre semanal", hint: "Lunes, puntaje y recompensas" },
  { key: "monthly", label: "Resumen del mes", hint: "El día 1" },
];

const STATUS_TEXT: Record<NotificationStatus, string> = {
  unsupported: "Este navegador no admite notificaciones. Instala la app para recibirlas.",
  unconfigured: "El servidor aún no tiene claves VAPID. Genera unas con pnpm flux:vapid.",
  denied: "Las bloqueaste en el navegador. Actívalas en los ajustes del sitio.",
  default: "Activa las notificaciones para recibir recordatorios y resúmenes.",
  subscribed: "Activadas en este dispositivo.",
};

/** Notificaciones (SPEC §9): el permiso se pide solo al tocar el botón. */
export function NotificationsCard({ settings }: { settings: Settings }) {
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void currentStatus().then(setStatus);
  }, []);

  const enable = async () => {
    setBusy(true);
    const result = await enableNotifications();
    setStatus(result.ok ? "subscribed" : result.status);
    setMessage(result.ok ? "Listo. Te avisaré cuando toque." : null);
    setBusy(false);
  };

  const disable = async () => {
    setBusy(true);
    await disableNotifications();
    setStatus("default");
    setMessage("Ya no recibirás avisos en este dispositivo.");
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    const ok = await sendTestNotification();
    setMessage(ok ? "Enviada. Debería llegarte en un momento." : "No se pudo enviar la prueba.");
    setBusy(false);
  };

  const updateSlot = (key: keyof Settings["notifications"], slot: NotificationSlot) => {
    void settingsRepo.update({ notifications: { ...settings.notifications, [key]: slot } });
  };

  const quiet = settings.notifications.quietHours;

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        Notificaciones
      </h2>

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {status ? STATUS_TEXT[status] : "Comprobando…"}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {status === "subscribed" ? (
          <>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void test()}>
              Enviar notificación de prueba
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void disable()}>
              Desactivar
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={busy || status === "unsupported" || status === "denied"}
            onClick={() => void enable()}
          >
            Activar notificaciones
          </Button>
        )}
      </div>

      {message && <p className="mt-3 text-[11px] text-muted-foreground">{message}</p>}

      <div className="mt-5 flex flex-col gap-3 border-t border-white/8 pt-4">
        {SLOTS.map((entry) => {
          const slot = settings.notifications[entry.key] as NotificationSlot;
          return (
            <div key={entry.key} className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-xs text-foreground/90">{entry.label}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{entry.hint}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <input
                  type="time"
                  aria-label={`Hora de ${entry.label.toLowerCase()}`}
                  value={slot.time}
                  onChange={(event) => updateSlot(entry.key, { ...slot, time: event.target.value })}
                  className="h-11 rounded-md border border-white/10 bg-transparent px-2 text-xs"
                />
                <button
                  type="button"
                  role="switch"
                  aria-checked={slot.enabled}
                  aria-label={entry.label}
                  onClick={() => updateSlot(entry.key, { ...slot, enabled: !slot.enabled })}
                  className={`h-11 min-w-16 rounded-md border px-3 text-[11px] ${
                    slot.enabled
                      ? "border-accent/40 text-accent"
                      : "border-white/10 text-muted-foreground"
                  }`}
                >
                  {slot.enabled ? "Sí" : "No"}
                </button>
              </span>
            </div>
          );
        })}

        <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-3">
          <span className="min-w-0">
            <span className="block text-xs text-foreground/90">Horas de silencio</span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              Nada se envía en ese rango.
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <input
              type="time"
              aria-label="Inicio de las horas de silencio"
              value={quiet.start}
              onChange={(event) =>
                void settingsRepo.update({
                  notifications: {
                    ...settings.notifications,
                    quietHours: { ...quiet, start: event.target.value },
                  },
                })
              }
              className="h-11 rounded-md border border-white/10 bg-transparent px-2 text-xs"
            />
            <span className="text-muted-foreground">–</span>
            <input
              type="time"
              aria-label="Fin de las horas de silencio"
              value={quiet.end}
              onChange={(event) =>
                void settingsRepo.update({
                  notifications: {
                    ...settings.notifications,
                    quietHours: { ...quiet, end: event.target.value },
                  },
                })
              }
              className="h-11 rounded-md border border-white/10 bg-transparent px-2 text-xs"
            />
          </span>
        </div>
      </div>
    </section>
  );
}
