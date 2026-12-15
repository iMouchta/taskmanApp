# Flux — Arquitectura

> El **cómo**. Las reglas de negocio están en `docs/SPEC.md`. Las decisiones y su porqué, en `docs/DECISIONS.md`.
> Antes de usar una API de TanStack Start, Nitro, Dexie o Drizzle, **verifica contra la versión instalada**
> (`node_modules/<paquete>/package.json` y su documentación); no asumas APIs de memoria.

---

## 1. Vista general

```
┌──────────────────────── Android · PWA instalada ────────────────────────┐
│                                                                         │
│  React UI (TanStack Router, rutas client-only)                          │
│     │  lee con useLiveQuery          escribe con repos                  │
│     ▼                                    │                              │
│  Dexie (IndexedDB) ◄────────────────────┘  ← fuente de verdad LOCAL     │
│     │   tablas de dominio + outbox + meta                               │
│     ▼                                                                   │
│  Sync engine ──── POST /api/sync (push outbox · pull por rev) ────┐     │
│                                                                   │     │
│  Service Worker: precache shell/assets · push · acciones ·        │     │
│                  background sync del outbox                       │     │
└───────────────────────────────────────────────────────────────────┼─────┘
                                                                    │ HTTPS (Tailscale, *.ts.net)
┌──────────────── Servidor Node (luego Raspberry Pi 3B+) ───────────┼─────┐
│  TanStack Start (Nitro, preset Node) — un solo proceso            ▼     │
│   ├─ /api/auth/*      sesión por cookie, contraseña única              │
│   ├─ /api/sync        LWW por registro, rev global monotónico          │
│   ├─ /api/push/*      suscripciones Web Push (VAPID)                   │
│   ├─ /api/client-errors, /api/health, /api/export, /api/import         │
│   ├─ Scheduler (tick 60 s): recordatorios, resúmenes, cierre semanal   │
│   └─ SQLite (better-sqlite3 + Drizzle, WAL) — copia MAESTRA            │
│  src/domain/* compartido con el cliente (mismo cálculo de puntajes)    │
└─────────────────────────────────────────────────────────────────────────┘
```

Puntos clave:

- **Offline-first**: la UI nunca espera a la red. Lee y escribe en IndexedDB; la sincronización ocurre detrás.
- **El servidor es la copia maestra** a largo plazo (el almacenamiento del navegador puede borrarse) y quien envía
  notificaciones con la app cerrada.
- **Una sola lógica de dominio** (`src/domain`), pura y testeada, usada por UI, sync y scheduler.

---

## 2. Stack

| Capa             | Elección                                                                            | Notas                                                                                                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework        | TanStack Start + Router (ya en el repo)                                             | `defaultSsr: false` en `src/start.tsx`: el servidor entrega el shell HTML y la app renderiza en cliente (los datos viven en IndexedDB, SSR no aporta y causaría hidratación vacía). |
| UI               | React 19, Tailwind v4, componentes Radix/shadcn existentes                          | Respetar tokens de `src/styles.css`.                                                                                                                                                |
| Hojas inferiores | `vaul` (ya instalado)                                                               | Formularios de alta/edición.                                                                                                                                                        |
| Toasts           | `sonner` (ya instalado)                                                             | Deshacer, avisos.                                                                                                                                                                   |
| Gráficos         | `recharts` (ya instalado)                                                           | Verificar compatibilidad con React 19; si falla, subir a la versión mayor compatible y anotarlo.                                                                                    |
| Fechas           | `date-fns` v4 + `@date-fns/tz`                                                      | Toda conversión pasa por `src/domain/time.ts`.                                                                                                                                      |
| Validación       | `zod`                                                                               | Esquemas compartidos cliente/servidor en `src/domain/schemas.ts`.                                                                                                                   |
| Gestos           | `@use-gesture/react`                                                                | Mazo de revisión y swipe en filas. Animaciones con transform + keyframes existentes.                                                                                                |
| DB cliente       | `dexie` + `dexie-react-hooks`                                                       |                                                                                                                                                                                     |
| DB servidor      | `better-sqlite3` + `drizzle-orm` + `drizzle-kit`                                    | Un archivo en `FLUX_DATA_DIR`.                                                                                                                                                      |
| Push             | `web-push`                                                                          | VAPID.                                                                                                                                                                              |
| Fuentes          | `@fontsource/jetbrains-mono`, `@fontsource/major-mono-display`, `@fontsource/vt323` | Eliminar Google Fonts del `<head>`.                                                                                                                                                 |
| Tests            | `vitest`, `fake-indexeddb`, `@testing-library/react`                                | Playwright solo en la fase final (smoke móvil).                                                                                                                                     |
| IDs              | UUIDv7 propio en `src/domain/ids.ts` (o `uuidv7`)                                   | Ordenables por tiempo, generados en el cliente.                                                                                                                                     |

Dependencias fuera de esta lista: solo si son claramente necesarias, y anotándolas en `DECISIONS.md`.

**Quitar**: `reportLovableError` / `src/lib/lovable-error-reporting*`, `@lovable.dev/vite-tanstack-config`
(reemplazar por un `vite.config.ts` explícito: `tanstackStart()`, `nitro(...)`, `viteReact()`, `tailwindcss()`,
`tsconfigPaths()`; leer primero cómo lo configura hoy el preset de Lovable), cualquier `lovable-tagger`, y las URLs
`og:image`/`twitter:image` de Lovable. `src/lib/error-capture` y `src/lib/error-page` son genéricas: se conservan,
se traducen al español y se adaptan.

---

## 3. Estructura de carpetas

```
src/
  domain/                 # TS puro. Sin React, sin IO, sin Date.now() implícito (el "ahora" se inyecta).
    time.ts               # logicalDate, weekId, monthId, rangos, formateo de LogicalDate
    ids.ts                # uuidv7
    schemas.ts            # zod: entidades sincronizables + settings
    habits.ts             # versión vigente, isDue, credit, isActive
    scoring.ts            # dayScore, weekScore, heatLevel, proyecciones
    streaks.ts            # rachas por tipo, mejores rachas, racha global
    rewards.ts            # tiers, grants deterministas, replay del ledger con tope
    reminders.ts          # qué notificación toca y cuándo (puro, lo usa el scheduler)
    summaries.ts          # datos de resúmenes diario/semanal/mensual
    tasks.ts              # vencidas, vistas, posponer
    quickAdd.ts           # parser de captura rápida
    money.ts              # parseo/formateo de montos en enteros, saldos
    __tests__/            # tests de todo lo anterior
  data/                   # Persistencia cliente
    db.ts                 # Dexie: esquema y migraciones de versión
    repos/                # habitsRepo, logsRepo, tasksRepo, rewardsRepo, financeRepo, settingsRepo…
    hooks/                # useToday, useDayScore, useHabits… (useLiveQuery)
    outbox.ts             # encolar cambios (dentro de la misma transacción que la escritura)
    seed.ts               # datos de onboarding y fixtures de desarrollo
  sync/
    engine.ts             # push/pull, reintentos con backoff, estado observable
    status.ts             # hook useSyncStatus
  server/                 # SOLO servidor. Nunca importar desde componentes.
    db/schema.ts          # Drizzle
    db/client.ts          # better-sqlite3, WAL, migraciones al arrancar
    auth.ts               # hash scrypt, sesiones, rate limit
    sync.ts               # handler de /api/sync
    push.ts               # web-push, suscripciones
    scheduler.ts          # tick, idempotencia, envío
    logger.ts             # JSON lines a FLUX_DATA_DIR/logs con rotación simple
    env.ts                # lectura y validación de variables (zod)
  routes/                 # Rutas de archivo (UI) + rutas de servidor /api/*
  components/
    ui/                   # shadcn existentes
    layout/               # AppShell, BottomNav, Header, SafeArea
    habits/ tasks/ deck/ rewards/ finance/ charts/ heatmap/
  pwa/
    sw.ts                 # service worker (fuente)
    register.ts           # registro + flujo de actualización
  lib/                    # utilidades genéricas, reportError
scripts/
  build-sw.ts             # compila sw.ts con esbuild e inyecta el manifiesto de precache
  hash-password.ts        # genera FLUX_PASSWORD_HASH
  gen-vapid.ts            # genera claves VAPID
  gen-icons.ts            # iconos PWA desde un SVG
```

---

## 4. Modelo de datos

### 4.1 Convenciones de toda entidad sincronizable

- `id: string` (UUIDv7, generado en el cliente; excepción: grants con id determinista `grant:{rewardId}:{weekId}`).
- `createdAt`, `updatedAt`: epoch ms del cliente que escribe. `deletedAt: number | null` (**soft delete**, nunca borrar filas sincronizadas).
- Campos JSON (`versions`, `reminders`, `subtasks`, `tiers`) se guardan como JSON (TEXT en SQLite).
- Solo en servidor: `rev: integer` (asignado al aplicar el cambio; monotónico global).

### 4.2 Tablas sincronizables

`settings` (una fila, id `"settings"`), `categories`, `routines`, `habits`, `habit_logs`, `rest_days`, `rewards`,
`reward_ledger`, `tasks`, `accounts`, `finance_categories`, `transactions`.

Tipos exactos: `docs/SPEC.md` §3, §4, §6, §8, §10. `settings`:

```ts
type Settings = {
  id: "settings";
  displayName: string;
  timezone: string; // IANA
  dayStartHour: number; // 0–6, por defecto 4
  blockBounds: { afternoon: string; night: string }; // "12:00", "19:00"
  restDaysPerMonth: number; // 4
  globalStreakThreshold: number; // 70
  currency: string | null; // ISO 4217
  notifications: {
    dailySummary: { enabled: boolean; time: string }; // 21:30
    morningSummary: { enabled: boolean; time: string }; // false, 08:00
    weeklyPreview: { enabled: boolean; time: string }; // domingo 20:00
    weeklyClose: { enabled: boolean; time: string }; // lunes 08:00
    monthly: { enabled: boolean; time: string }; // día 1, 09:00
    quietHours: { start: string; end: string }; // 23:00–07:00
  };
  onboardingDoneAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: null;
};
```

### 4.3 Tablas solo cliente (Dexie)

- `outbox`: `{ seq (auto), table, recordId, record (snapshot completo), queuedAt }`. Coalescer por `table+recordId`
  (se guarda solo el último snapshot).
- `meta`: `lastRev`, `clientId`, `lastSyncAt`, `lastSyncError`, estado del temporizador de enfoque, cola de errores.

### 4.4 Tablas solo servidor (SQLite)

- `sessions` (`id` aleatorio de 32 bytes guardado como hash SHA-256, `createdAt`, `expiresAt`, `lastSeenAt`, `userAgent`).
- `push_subscriptions` (`endpoint` único, `keys`, `createdAt`, `lastOkAt`).
- `notification_log` (`key` único, `sentAt`, `kind`, `payload`) — idempotencia.
- `snoozes` (`key`, `fireAt`).
- `client_errors` (`hash`, `message`, `stack`, `context`, `count`, `firstAt`, `lastAt`).
- `server_meta` (`globalRev`, `schemaVersion`).

### 4.5 Índices Dexie (orientativo)

```ts
db.version(1).stores({
  settings: "id",
  categories: "id, updatedAt",
  routines: "id, order, updatedAt",
  habits: "id, routineId, polarity, updatedAt",
  habit_logs: "id, habitId, date, [habitId+date], updatedAt",
  rest_days: "id, date, updatedAt",
  rewards: "id, linkedHabitId, updatedAt",
  reward_ledger: "id, rewardId, weekId, habitLogId, updatedAt",
  tasks: "id, status, scheduledDate, dueDate, updatedAt",
  accounts: "id, order, updatedAt",
  finance_categories: "id, kind, updatedAt",
  transactions: "id, accountId, toAccountId, date, updatedAt",
  outbox: "++seq, [table+recordId]",
  meta: "key",
});
```

Los repos filtran `deletedAt == null` por defecto.

---

## 5. Sincronización

Usuario único, casi siempre un solo dispositivo → **Last-Write-Wins por registro** con cursor `rev` del servidor.
Sin CRDTs.

### 5.1 Escritura local

Toda escritura pasa por un repo que, **en una sola transacción Dexie**, actualiza la tabla (con
`updatedAt = now()`) y encola el snapshot en `outbox`. Los componentes nunca escriben en Dexie directamente.

### 5.2 Protocolo `POST /api/sync`

```ts
// request
{
  clientId: string;
  since: number;
  changes: {
    table: SyncTable;
    record: unknown;
  }
  [];
} // máx. 500 cambios
// response
{
  applied: {
    table: SyncTable;
    id: string;
    rev: number;
  }
  [];
  rejected: {
    table: SyncTable;
    id: string;
    reason: string;
  }
  []; // validación zod
  changes: {
    table: SyncTable;
    record: unknown;
    rev: number;
  }
  []; // rev > since
  newRev: number;
  hasMore: boolean;
}
```

Servidor, en una transacción SQLite:

1. Valida cada `record` con el esquema zod de su tabla. Inválido → `rejected` (el cliente lo reporta y lo saca del outbox).
2. Si no existe o `incoming.updatedAt > existing.updatedAt` → upsert con `rev = ++globalRev`. Empate o anterior → se ignora (gana el servidor y vuelve en `changes`).
3. Devuelve todo lo que tenga `rev > since` (paginado con `hasMore`), incluyendo lo recién aplicado (para que el cliente conozca su `rev`).

Cliente:

1. Lee el outbox (por `seq`), envía, borra del outbox las entradas aplicadas/rechazadas **solo si su snapshot no cambió mientras tanto** (comparar `updatedAt`).
2. Aplica `changes` en Dexie **sin** encolar (bandera interna del repo), salvo que exista una versión local más nueva pendiente en el outbox.
3. Guarda `lastRev = newRev`; repite si `hasMore`.

### 5.3 Disparadores

Al abrir la app, evento `online`, `visibilitychange → visible`, 2 s después de la última escritura (debounce), cada
60 s en primer plano, y **Background Sync** (`sync` en el service worker, Chrome Android) para empujar el outbox
cuando vuelve la conexión. El SW solo empuja; el _pull_ lo hace la app al abrirse.

### 5.4 Estados y errores

- `useSyncStatus()`: `idle | syncing | offline | unauthorized | error`, cambios pendientes, última sync.
- `401` → pausar sync, banner discreto "Inicia sesión para sincronizar". La app sigue funcionando local.
- Errores de red → backoff exponencial (2 s → 5 min). Nunca bloquear la UI.
- Primer inicio en un dispositivo nuevo (o tras importar): pull completo desde `since = 0`.
- Registros derivados con id determinista (grants) → el upsert evita duplicados aunque cliente y servidor los generen.

### 5.5 Tests de sync

Motor de sync contra un handler en memoria (SQLite `:memory:` + `fake-indexeddb`): escritura offline, conflicto LWW,
coalescencia del outbox, `hasMore`, 401, cambio local durante una sync en vuelo.

---

## 6. Servidor

### 6.1 Runtime

- Node 22 LTS (o superior), Nitro con **preset Node** (verificar el nombre exacto del preset y cómo se configura en la
  versión de Nitro instalada, que es una beta v3). `server.tsx` actual tiene firma tipo Worker
  (`fetch(request, env, ctx)`): conservarlo si Nitro lo envuelve correctamente en Node; si no, adaptarlo.
- Un solo proceso. El scheduler arranca con el servidor (plugin de Nitro o import en el entry del servidor; elegir el
  mecanismo que la versión instalada soporte y anotarlo).
- Rutas `/api/*` como **server routes** de TanStack Start (comprobar la API en la versión instalada).

### 6.2 Variables de entorno (`src/server/env.ts`, validadas con zod; `.env.example` en el repo)

```
FLUX_DATA_DIR=./data              # SQLite, logs, backups
FLUX_PASSWORD_HASH=               # generado con `npm run flux:hash-password`
FLUX_SESSION_DAYS=90
FLUX_VAPID_PUBLIC=
FLUX_VAPID_PRIVATE=
FLUX_VAPID_SUBJECT=mailto:yo@example.com
FLUX_PUBLIC_ORIGIN=               # https://flux.<tailnet>.ts.net (para cookies y push)
PORT=3000
```

### 6.3 Base de datos

- `better-sqlite3`, `PRAGMA journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`.
- Migraciones `drizzle-kit` versionadas en el repo; se aplican al arrancar.
- Respaldo: script `npm run flux:backup` que usa la API de backup de SQLite a `FLUX_DATA_DIR/backups/flux-YYYY-MM-DD.db` y conserva 14.

### 6.4 Autenticación (usuario único)

- Contraseña única; hash **scrypt** de `node:crypto` (sin dependencias nativas extra) en `FLUX_PASSWORD_HASH`
  (`scrypt$N$r$p$salt$hash`). Comparación con `timingSafeEqual`.
- `POST /api/auth/login` → crea sesión, cookie `flux_session`: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=90d`,
  **renovación deslizante** (si quedan < 30 días, extender).
- Rate limit en memoria: 5 intentos / 15 min por IP, luego espera exponencial. Registrar intentos fallidos en el log.
- Todas las `/api/*` excepto `login` y `health` requieren sesión válida.
- CSRF: `SameSite=Lax` + cabecera obligatoria `X-Flux: 1` en peticiones que modifican (POST/PUT/DELETE).
- En desarrollo sin `FLUX_PASSWORD_HASH`: aceptar la contraseña `dev` y mostrar una advertencia en el log. En producción, sin hash → no arrancar.
- Rutas de la UI: `beforeLoad` del layout autenticado consulta `/api/auth/session` **solo si hay red**; sin red, se
  confía en la sesión local conocida y se sigue offline.

### 6.5 Scheduler

- Tick alineado al minuto. En cada tick, con la zona de `settings.timezone`:
  - Recordatorios de hábitos y tareas (`src/domain/reminders.ts` decide; el scheduler envía).
  - Resúmenes (diario, matinal, previa semanal, cierre semanal, mensual).
  - **Cierre semanal**: al iniciar el lunes lógico, upsert de grants (mismos ids deterministas que el cliente).
  - Snoozes vencidos.
- Idempotencia por `notification_log.key`. Ventana de recuperación: 10 min (tras reinicio no se envían avisos viejos).
- Horas de silencio respetadas.
- Suscripciones que responden 404/410 → borrar.

### 6.6 Push

- `POST /api/push/subscribe` (guarda/actualiza), `DELETE /api/push/subscribe`, `POST /api/push/test`.
- Payload JSON: `{ title, body, tag, url, actions?: [{ action, title }], data: { kind, habitId?, taskId?, date? } }`.
- `tag` por entidad y día para que un aviso nuevo reemplace al anterior del mismo tipo.

### 6.7 Errores y logs

- `src/lib/reportError.ts` reemplaza a `reportLovableError`: `console.error` + cola en Dexie + envío a
  `POST /api/client-errors` cuando hay red. Deduplicar por hash de `message+stack`; máximo 20 por hora.
- Servidor: logger propio JSON lines (`level`, `msg`, `time`, `context`) en `FLUX_DATA_DIR/logs/app.log` con rotación
  por tamaño (5 MB × 5 archivos) + consola.
- `ErrorComponent` y `NotFoundComponent` del root: traducir al español y adaptar al estilo de la app.

---

## 7. PWA

### 7.1 Manifest (`public/manifest.webmanifest`)

```json
{
  "name": "Flux — Tu ritmo diario",
  "short_name": "Flux",
  "lang": "es",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#0b0b0b",
  "theme_color": "#000000",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    {
      "src": "/icons/maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ],
  "shortcuts": [
    { "name": "Nueva tarea", "url": "/tareas?nueva=1" },
    { "name": "Registrar caída", "url": "/?caida=1" },
    { "name": "Revisión rápida", "url": "/revision" },
    { "name": "Nuevo movimiento", "url": "/finanzas?nuevo=1" }
  ]
}
```

Iconos: monograma "F" sobre fondo casi negro en el estilo del design system, generados con `scripts/gen-icons.ts`
(`sharp` como devDependency). Verificar `background_color` contra el token real (`oklch(0.07 0 0)`).

### 7.2 Service worker

- Fuente en `src/pwa/sw.ts`, compilado con **esbuild** en `scripts/build-sw.ts` después de `vite build`. El script lee
  la salida del cliente y genera la lista de precache (shell `/`, assets con hash, fuentes, iconos) con un hash de versión.
  Si en la Fase 7 se comprueba que `vite-plugin-pwa`/Serwist funciona sin fricción con esta versión de Vite y TanStack
  Start, se puede usar en su lugar; anotar la decisión.
- Estrategias:
  - Navegaciones: network-first con timeout de 3 s → shell cacheado (todas las rutas son client-only, así que el
    mismo shell sirve para cualquier URL).
  - `/assets/*` y fuentes: cache-first (inmutables por hash).
  - `/api/*`: siempre red (la sync maneja el offline).
- Actualización: el SW nuevo queda en espera; la app muestra un toast "Nueva versión disponible · Actualizar" →
  `postMessage({ type: "SKIP_WAITING" })` → recarga.
- Eventos: `push` (mostrar notificación), `notificationclick` (acciones "Hecho"/"En 1 h"/abrir URL), `sync`
  (empujar outbox). Para "Hecho", el SW escribe el registro en Dexie (mismo módulo `db.ts`) y en el outbox, y
  dispara un push de sync; si falla, queda en el outbox.
- En desarrollo el SW está desactivado salvo `VITE_ENABLE_SW=1`.
- Tras login/onboarding: `navigator.storage.persist()`; mostrar el resultado en Ajustes.

### 7.3 Detalles de "app nativa" en Android

- `viewport-fit=cover` (ya está) + `env(safe-area-inset-*)` en cabecera y navegación inferior.
- `overscroll-behavior: none` en `body` (evita pull-to-refresh accidental), `-webkit-tap-highlight-color: transparent`,
  `touch-action: manipulation` en controles, `user-select: none` en elementos interactivos (no en textos).
- Inputs con `font-size ≥ 16px`. Objetivos táctiles ≥ 44 px.
- `<html lang="es">`, `theme-color` coherente, `color-scheme: dark`.
- Altura con `dvh`, no `vh`.
- Prompt de instalación propio (`beforeinstallprompt`) en Ajustes y al terminar el onboarding.

---

## 8. Rendimiento y calidad

- Los volúmenes son pequeños (años de datos = decenas de miles de filas). Calcular puntajes en memoria con memoización
  por rango; no materializar puntajes en la DB. Presupuesto: calcular 120 días de heatmap < 30 ms en un Android de gama media.
- Code splitting por ruta (Progreso/recharts y Finanzas cargan aparte).
- Accesibilidad: cada gesto tiene botón equivalente; `aria-label` en español legible ("viernes 4 de diciembre, 72 %");
  foco visible; contraste AA con los tokens existentes; `prefers-reduced-motion` respetado.
- Sin analítica, sin servicios de terceros (salvo el servicio push del navegador).

---

## 9. Despliegue en la Raspberry Pi 3B+ (NO ejecutar hasta que se pida — ver Fase 12)

Restricciones a tener en cuenta desde ya para no cerrar puertas:

- 1 GB de RAM, CPU Cortex-A53 → **Raspberry Pi OS Lite 64-bit**, Node 22 arm64, `--max-old-space-size=256`.
- **No compilar en la Pi**: construir en otra máquina (o Docker `buildx` para `linux/arm64`) y copiar `.output`;
  instalar `better-sqlite3` con binario precompilado arm64.
- `systemd` con reinicio automático; datos en `FLUX_DATA_DIR` (idealmente un SSD por USB, no la microSD, por desgaste).
- **Tailscale** en la Pi y en el teléfono; HTTPS con certificado `*.ts.net` vía `tailscale serve` (requiere activar
  MagicDNS y HTTPS en el tailnet). La app no queda expuesta a internet. En Android, Tailscale como VPN siempre activa.
- Las notificaciones push llegan aunque Tailscale esté apagado (salen por el servicio push de Google); abrir la app sí requiere Tailscale.
- Respaldo diario con `flux:backup` por timer de systemd + copia fuera de la Pi.
