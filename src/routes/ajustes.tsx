import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { AppCard } from "@/components/layout/AppCard";
import { AppShell, type ShellContext } from "@/components/layout/AppShell";
import { NotificationsCard } from "@/components/settings/NotificationsCard";
import { Button, Sheet, Stepper, undoToast } from "@/components/ui";
import { resetLocalData } from "@/data/bootstrap";
import { buildCsv, CSV_LABELS, type CsvKind } from "@/data/exportCsv";
import { useSession, useSyncStatus, useTimeSettings, useToday } from "@/data/hooks";
import { settingsRepo } from "@/data/repos";
import { logout } from "@/data/session";
import { requestSync } from "@/data/syncScheduler";
import type { SyncState } from "@/data/sync";
import type { Settings } from "@/domain/schemas";

export const Route = createFileRoute("/ajustes")({
  head: () => ({ meta: [{ title: "Flux — Ajustes" }] }),
  component: SettingsRoute,
});

const STATE_LABEL: Record<SyncState, string> = {
  idle: "Al día",
  syncing: "Sincronizando…",
  offline: "Sin conexión",
  unauthorized: "Sin sesión",
  error: "Con problemas",
};

function SettingsRoute() {
  return <AppShell title="Ajustes">{(context) => <SettingsScreen {...context} />}</AppShell>;
}

function SettingsScreen({ settings }: ShellContext) {
  return (
    <div className="flex flex-col gap-6">
      <SyncCard />
      <AppCard />
      <NotificationsCard settings={settings} />
      <DayCard settings={settings} />
      <DataCard />
      <About />
    </div>
  );
}

function SyncCard() {
  const status = useSyncStatus();
  const session = useSession();

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        Sincronización
      </h2>

      <p className="mt-2 text-sm text-foreground/90">
        {status ? STATE_LABEL[status.state] : "…"}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {status?.pending ? `${status.pending} cambios sin subir · ` : "Nada pendiente · "}
        {status?.lastSyncAt
          ? `última ${new Date(status.lastSyncAt).toLocaleString("es", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}`
          : "aún sin sincronizar"}
      </p>
      {status?.lastSyncError && status.lastSyncError !== "unauthorized" && (
        <p className="mt-1 text-[11px] text-destructive">Último error: {status.lastSyncError}</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => requestSync()}>
          Sincronizar ahora
        </Button>
        {session?.authenticated ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void logout();
            }}
          >
            Cerrar sesión
          </Button>
        ) : (
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-lg border border-white/10 px-3 text-xs text-foreground/80"
          >
            Iniciar sesión
          </Link>
        )}
      </div>
    </section>
  );
}

function DayCard({ settings }: { settings: Settings }) {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Tu día</h2>

      <div className="mt-4 flex flex-col gap-4">
        <Row label="Empieza a las" hint="Antes de esta hora, todo cuenta como ayer.">
          <Stepper
            label="Hora de inicio del día"
            value={settings.dayStartHour}
            min={0}
            max={6}
            unit="h"
            onChange={(dayStartHour) => void settingsRepo.update({ dayStartHour })}
          />
        </Row>

        <Row label="Días de descanso" hint="Cuántos puedes usar cada mes.">
          <Stepper
            label="Días de descanso por mes"
            value={settings.restDaysPerMonth}
            min={0}
            max={31}
            onChange={(restDaysPerMonth) => void settingsRepo.update({ restDaysPerMonth })}
          />
        </Row>

        <Row label="Umbral de racha" hint="Porcentaje diario que mantiene la racha.">
          <Stepper
            label="Umbral de la racha global"
            value={settings.globalStreakThreshold}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(globalStreakThreshold) =>
              void settingsRepo.update({ globalStreakThreshold })
            }
          />
        </Row>

        <Row label="Zona horaria" hint={settings.timezone}>
          <span className="text-[11px] text-muted-foreground">del dispositivo</span>
        </Row>
      </div>
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-xs text-foreground/90">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
      <span className="shrink-0">{children}</span>
    </div>
  );
}

function DataCard() {
  // El nombre del archivo lleva la fecha lógica, no la UTC (SPEC §2.3).
  const today = useToday(useTimeSettings());
  const [resetOpen, setResetOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const [confirmation, setConfirmation] = useState("");

  const download = (content: string, filename: string, type: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = async (kind: CsvKind) => {
    const content = await buildCsv(kind);
    download(content, `flux-${kind}-${today ?? "copia"}.csv`, "text/csv;charset=utf-8");
    setMessage(`${CSV_LABELS[kind]} en CSV descargados.`);
  };

  const exportData = async () => {
    try {
      const response = await fetch("/api/export", { headers: { "x-flux": "1" } });
      if (!response.ok) {
        setMessage(response.status === 401 ? "Inicia sesión para exportar." : "No se pudo exportar.");
        return;
      }
      download(
        JSON.stringify(await response.json(), null, 2),
        `flux-backup-${today ?? "copia"}.json`,
        "application/json",
      );
      setMessage("Copia descargada.");
    } catch {
      setMessage("Sin conexión con el servidor.");
    }
  };

  const importData = async (file: File) => {
    try {
      setPendingImport(null);
      const parsed = JSON.parse(await file.text()) as { tables?: unknown };
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "content-type": "application/json", "x-flux": "1" },
        body: JSON.stringify({ tables: parsed.tables ?? parsed }),
      });
      if (!response.ok) {
        setMessage("No se pudo importar.");
        return;
      }
      const result = (await response.json()) as { imported: number; rejected: number };
      setMessage(
        `Importados ${result.imported} registros${
          result.rejected > 0 ? `, ${result.rejected} descartados` : ""
        }. Sincroniza para traerlos.`,
      );
    } catch {
      setMessage("El archivo no parece una copia de Flux.");
    }
  };

  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Datos</h2>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void exportData()}>
          Exportar JSON
        </Button>
        {(Object.keys(CSV_LABELS) as CsvKind[]).map((kind) => (
          <Button key={kind} variant="ghost" size="sm" onClick={() => void exportCsv(kind)}>
            CSV · {CSV_LABELS[kind]}
          </Button>
        ))}
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-white/10 px-3 text-xs text-foreground/80">
          Importar
          <input
            type="file"
            accept="application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                setConfirmation("");
                setPendingImport(file);
              }
            }}
          />
        </label>
        <Button variant="ghost" size="sm" onClick={() => setResetOpen(true)}>
          Borrar datos locales
        </Button>
      </div>

      {message && <p className="mt-3 text-[11px] text-muted-foreground">{message}</p>}

      <Sheet
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Borrar los datos de este dispositivo"
        description="Se vacía IndexedDB. Lo que ya está en el servidor vuelve al sincronizar."
        footer={
          <div className="flex gap-2">
            <Button size="block" variant="ghost" onClick={() => setResetOpen(false)}>
              Cancelar
            </Button>
            <Button
              size="block"
              variant="destructive"
              onClick={() => {
                setResetOpen(false);
                void resetLocalData().then(() => {
                  undoToast("Datos locales borrados", async () => {
                    requestSync();
                  });
                  requestSync();
                });
              }}
            >
              Borrar
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-foreground/80">
          Úsalo si algo quedó raro en este teléfono. Lo que no se haya subido todavía se pierde.
        </p>
      </Sheet>

      <Sheet
        open={pendingImport !== null}
        onOpenChange={(open) => {
          if (!open) setPendingImport(null);
        }}
        title="Reemplazar todos los datos"
        description="La copia sustituye lo que hay en el servidor."
        footer={
          <div className="flex gap-2">
            <Button size="block" variant="ghost" onClick={() => setPendingImport(null)}>
              Cancelar
            </Button>
            <Button
              size="block"
              variant="destructive"
              disabled={confirmation.trim().toUpperCase() !== "REEMPLAZAR"}
              onClick={() => {
                const file = pendingImport;
                if (file) void importData(file);
              }}
            >
              Reemplazar
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-foreground/80">
          Vas a importar <span className="text-foreground">{pendingImport?.name}</span>. Todo lo
          que haya ahora se reemplaza. Para confirmar, escribe REEMPLAZAR.
        </p>
        <input
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          aria-label="Escribe REEMPLAZAR para confirmar"
          placeholder="REEMPLAZAR"
          className="mt-4 min-h-11 w-full rounded-lg border border-white/10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground"
        />
      </Sheet>
    </section>
  );
}

function About() {
  return (
    <section className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <h2 className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Flux</h2>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        App personal de hábitos, recompensas, tareas y finanzas. Funciona sin conexión; sincroniza
        con tu propio servidor cuando lo alcanza.
      </p>
      <Link
        to="/bienvenida"
        className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-white/10 px-3 text-xs text-foreground/80"
      >
        Repasar la bienvenida
      </Link>
    </section>
  );
}
