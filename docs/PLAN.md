# Flux — Plan de implementación

Reglas del plan:

- Se trabaja **en orden**. Una fase termina cuando todos sus criterios de aceptación se cumplen y pasan
  `npm run typecheck`, `npm run lint`, `npm test` y `npm run build` (usar el gestor de paquetes que indique el lockfile).
- Al cerrar cada fase: marcar las casillas, anotar en la sección **Bitácora** (al final) qué se hizo, qué quedó
  pendiente y cualquier desvío, y hacer un commit (`feat(fase-N): …`).
- Si una sesión se corta o se compacta el contexto, retomar leyendo este archivo y la Bitácora.
- Ante una ambigüedad: elegir la opción más simple coherente con `SPEC.md`, anotarla en `DECISIONS.md` y seguir.
  Detenerse a preguntar solo ante decisiones irreversibles (borrar datos, cambiar el modelo de forma incompatible).

---

## Fase 0 — Auditoría y saneamiento

- [x] Leer el repo completo: rutas, componentes, `mock-data.ts`, `vite.config.ts`, `src/lib/*`, `components/ui`.
- [x] Escribir en la Bitácora un **mapa del prototipo**: cada pantalla/componente existente → pantalla de SPEC §11
      (reutilizar / adaptar / reemplazar / eliminar).
- [x] Eliminar dependencias y código de Lovable (ARCHITECTURE §2): `reportLovableError`, preset de Vite, tagger,
      `og:image`/`twitter:image`. Escribir un `vite.config.ts` explícito equivalente.
- [x] `reportError` provisional (solo consola) en lugar de `reportLovableError`.
- [x] `<html lang="es">`, textos de `ErrorComponent`/`NotFoundComponent`/`error-page` en español.
- [x] Fuentes autoalojadas con `@fontsource/*`; quitar Google Fonts y `preconnect`.
- [x] `defaultSsr: false` en `src/start.tsx` (conservando el middleware de errores).
- [x] Scripts: `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:watch`.
- [x] Vitest configurado (entorno `node` para dominio, `jsdom` para componentes).
- [x] Regla de lint (o test con búsqueda en el código) que prohíba `toISOString().slice(0, 10)` y `new Date("YYYY-MM-DD")` fuera de `src/domain/time.ts`.
- [x] Corregir de inmediato en el heatmap el formateo de fecha (`timeZone: "UTC"`) aunque luego se refactorice.

**Aceptación**: `dev` y `build` funcionan; no queda ninguna referencia a Lovable (salvo historial de git); la app se ve
igual que antes con las fuentes locales; existe el mapa del prototipo en la Bitácora.

---

## Fase 1 — Dominio puro (sin UI)

- [x] `time.ts`: `logicalDate`, `today(now, settings)`, `addDays`, `weekId`, `weekRange`, `monthId`, `monthRange`,
      `isoWeekday`, `formatLogicalDate` (es), comparaciones.
- [x] `ids.ts` (UUIDv7) y `schemas.ts` (zod de todas las entidades de SPEC + `Settings`).
- [x] `habits.ts`: versión vigente por fecha, `isActive`, `isDue`, `credit`, agregación de registros por día.
- [x] `scoring.ts`: `dayScore` (`{ date, percent, points, expected, level, isRest, hasUncoveredFall }`),
      `weekScore` (incluye desglose por hábito), `projection` ("qué falta para X %").
- [x] `streaks.ts`, `rewards.ts` (tiers, grant determinista, replay con tope, saldo), `reminders.ts`, `summaries.ts`,
      `tasks.ts`, `quickAdd.ts`, `money.ts`.
- [x] Tests:
  - [x] Todos los ejemplos de SPEC §5.3 y §6.4 con los números exactos.
  - [x] Todos los casos de SPEC §13 que aplican al dominio (1–7, 9, 11, 13).
  - [x] `logicalDate`: 01:59 / 03:59 / 04:00 con corte 4; 21:00 en `America/La_Paz` (UTC−4) no salta de día;
        `Europe/Madrid` en el cambio de hora; corte 0.
  - [x] Rachas con días de descanso intermedios; hoy pendiente no rompe; `perWeek` por semanas.
  - [x] `reminders`: no envía si cumplido, descanso, silencio; `onlyIfBehind` según SPEC §9.1.
  - [x] `quickAdd`: al menos 15 frases ("llamar a Ana mañana @15:00 !! #rel 20m", "deploy !vie !!!", sin tokens…).
  - [x] `money`: parseo "12,50" / "12.50" / "1.234,56" → enteros; saldos con transferencias.

**Aceptación**: cobertura ≥ 90 % en `src/domain`; ningún import de React, Dexie ni servidor dentro de `src/domain`.

---

## Fase 2 — Persistencia local

- [x] `data/db.ts` (Dexie, esquema ARCHITECTURE §4.5), repos con soft delete y outbox transaccional.
- [x] Hooks reactivos (`useLiveQuery`): `useSettings`, `useToday` (se actualiza al cruzar la hora de corte),
      `useHabits`, `useDayScores(range)`, `useWeekScore`, `useTasks(view)`, `useRewardBalance`, `useAccounts`…
- [x] `seed.ts`: categorías de tareas (las del prototipo), categorías de finanzas, settings por defecto;
      fixture de desarrollo con 120 días de historia **generada con el dominio y fechas lógicas correctas**
      (reemplaza `buildHabitHistory`).
- [x] Eliminar el uso de `mock-data.ts` en la UI (borrarlo al final de la fase).
- [x] Tests de repos con `fake-indexeddb` (escritura + outbox en la misma transacción, soft delete, coalescencia).

**Aceptación**: los datos persisten al recargar; la app funciona con la red desactivada en DevTools; ninguna pantalla
importa `mock-data`.

---

## Fase 3 — Hoy, Hábitos y Rutinas

- [x] `AppShell`: cabecera con fecha lógica, racha global, anillo de puntaje, chip de reserva; navegación inferior de 5
      pestañas con safe areas.
- [x] Hoy (SPEC §11.1) completo excepto tareas (placeholder) y mazo.
- [x] Registrar hábito: toque = registrar/deshacer (check); mantener = hoja con valor (duración/cantidad) y fecha
      (permite días pasados).
- [x] Registrar caída: hoja con stepper, fecha, y toggle de reserva (la reserva puede mostrarse en 0 hasta la Fase 4).
- [x] Marcar/desmarcar día de descanso con cupo mensual y aviso de que los hábitos malos siguen contando.
- [x] CRUD de hábitos con versiones ("desde hoy" / "también al pasado"), archivar, eliminar con confirmación.
- [x] Rutinas: CRUD, reordenar rutinas y hábitos dentro (arrastrar con alternativa accesible).
- [x] **Heatmap refactorizado**: recibe `DayScore[]`; celdas vacías antes del inicio y en el futuro; marca de descanso y
      de caída no cubierta; se desplaza al final (hoy) al montar; detalle del día seleccionado con hábitos, caídas,
      puntos y enlace a `/resumen/dia/$fecha`; `aria-label` legible en español. Mantener el aspecto actual.
- [x] Hábitos (`/habitos`) y detalle (`/habitos/$id`) según SPEC §11.2.

**Aceptación**: los casos de SPEC §13 (1, 5, 6, 7, 11) se pueden verificar a mano en la UI; el heatmap coincide con los
tests de `scoring`.

---

## Fase 4 — Recompensas

- [x] CRUD de recompensas (tiers, tope, hábito vinculado, saldo inicial).
- [x] Cierre semanal en el cliente al abrir la app (y al cruzar el lunes lógico con la app abierta), idempotente.
- [x] Integración con caídas: cubrir con reserva, `redeem` vinculado, borrado en cascada lógico.
- [x] Uso manual para recompensas sin hábito.
- [x] Pantalla `/recompensas` y tarjeta "Esta semana" con progreso hacia cada tier y proyección.
- [x] Hoja de "cierre de semana" la primera vez que se abre la app en la semana nueva.

**Aceptación**: SPEC §6.4 reproducible a mano; reabrir la app varias veces el lunes no duplica grants.

---

## Fase 5 — Tareas, Revisión rápida y Temporizador

- [x] `/tareas` con captura rápida (chips de tokens reconocidos), segmentos, hoja de detalle con subtareas.
- [x] Swipe horizontal en filas (→ completar, ← mañana) con deshacer.
- [x] Tareas en Hoy (vencidas + línea de tiempo).
- [x] Sugerencia "¿Se repite? Créalo como hábito" con conversión.
- [x] `/revision`: mazo según SPEC §11.7 (gestos, umbrales, botones, vibración, deshacer, reduced motion, pantalla final).
      La lógica del mazo (orden, acciones, deshacer) en un reducer puro con tests.
- [x] Temporizador de enfoque (SPEC §11.8) que sobrevive a que se cierre la app.

**Aceptación**: en un viewport de 390×844 con emulación táctil, se puede vaciar un mazo de 10 elementos solo con gestos
y deshacer cualquiera de las acciones.

---

## Fase 6 — Servidor y sincronización

- [x] Nitro con preset Node; `npm run build && node .output/server/index.mjs` (o el comando que corresponda) sirve la app.
- [x] `src/server/env.ts`, `.env.example`, scripts `flux:hash-password`, `flux:backup`.
- [x] SQLite + Drizzle: esquema espejo de las tablas sincronizables + tablas de servidor; migraciones al arrancar.
- [x] Auth completa (ARCHITECTURE §6.4) + `/login` + layout autenticado que funciona offline.
- [x] `/api/sync` + motor de sync del cliente (ARCHITECTURE §5) + `useSyncStatus` + estado en Ajustes.
- [x] Cierre semanal también en el servidor (mismo dominio, ids deterministas).
- [x] `/api/client-errors` + `reportError` definitivo con cola offline. Logger del servidor.
- [x] `/api/health`, `/api/export`, `/api/import` (reemplazo completo).
- [x] Tests: handler de sync con SQLite en memoria; auth (login correcto/incorrecto, rate limit, expiración, CSRF);
      motor de sync (ARCHITECTURE §5.5).

**Aceptación**: con dos perfiles de navegador logueados, un cambio hecho offline en uno aparece en el otro tras volver
la conexión; borrar IndexedDB y volver a entrar recupera todos los datos desde el servidor.

---

## Fase 7 — PWA

- [x] Manifest, iconos (`scripts/gen-icons.ts`), `theme-color`, `color-scheme`.
- [x] Service worker (ARCHITECTURE §7.2) + `scripts/build-sw.ts` integrado en `build`.
- [x] Flujo de actualización con toast; registro solo en producción (o con `VITE_ENABLE_SW=1`).
- [x] `storage.persist()`, prompt de instalación propio, atajos del manifest funcionando (`?nueva=1`, `?caida=1`…).
- [x] Ajustes de "app nativa" (ARCHITECTURE §7.3).
- [x] Background Sync del outbox desde el SW.

**Aceptación**: Lighthouse PWA/installable sin errores; con la red cortada, abrir la app instalada carga y permite
registrar; al volver la red, sincroniza sola.

---

## Fase 8 — Notificaciones

- [x] `scripts/gen-vapid.ts`; `/api/push/*`; suscripción desde Ajustes/onboarding (permiso pedido desde un botón).
- [x] Scheduler (ARCHITECTURE §6.5) con idempotencia, ventana de 10 min y horas de silencio.
- [x] Recordatorios por hábito (con `onlyIfBehind`) y por tarea.
- [x] Resúmenes diario, matinal, previa semanal, cierre semanal y mensual (textos en `src/domain/summaries.ts`, testeados).
- [x] Acciones "Hecho" / "En 1 h" / "Hecha" / "Mañana" desde el SW.
- [x] Botón "Enviar notificación de prueba" en Ajustes.

**Aceptación**: con el reloj del servidor simulado (inyectar `now`), un test recorre una semana completa y verifica
exactamente qué notificaciones se envían y cuáles no.

---

## Fase 9 — Progreso y resúmenes

- [x] `/progreso` (SPEC §11.4) con gráficos recharts usando solo tokens del design system.
- [x] `/resumen/dia/$fecha`, `/resumen/semana/$semana`, `/resumen/mes/$mes` (los abren las notificaciones).
- [x] Estadísticas por hábito y de hábitos malos (SPEC §6.3).

**Aceptación**: los números de las pantallas coinciden con los de `summaries.ts` para el fixture de desarrollo.

---

## Fase 10 — Finanzas

- [x] Cuentas, categorías, movimientos (SPEC §10) con alta rápida en ≤ 3 toques.
- [x] Resumen mensual, egresos por categoría, lista por día, selector de mes.
- [x] Atajo `/finanzas?nuevo=1`. Incluir finanzas en el resumen mensual.

**Aceptación**: transferencias no alteran el total; los saldos coinciden con `money.ts` en tests.

---

## Fase 11 — Onboarding, ajustes, exportar/importar y pulido

- [x] Onboarding `/bienvenida` (SPEC §11.9) con los hábitos y la recompensa iniciales.
- [x] Ajustes completos (SPEC §11.6).
- [x] Exportar JSON/CSV, importar JSON con confirmación.
- [x] Estados vacíos, nombres largos, 0/50 elementos (SPEC §13.14); revisión de accesibilidad y `prefers-reduced-motion`.
- [x] Rendimiento: medir el cálculo del heatmap (< 30 ms para 120 días con CPU ×4 más lenta en DevTools).
- [x] Playwright smoke en viewport móvil: onboarding → registrar hábito → caída cubierta → tarea por captura rápida →
      vaciar mazo → movimiento → offline → volver online.
- [x] README del repo actualizado: cómo correr en local, variables, scripts, cómo generar contraseña/VAPID.

**Aceptación**: el smoke pasa; ninguna pantalla muestra texto en inglés; todos los casos de SPEC §13 verificados.

---

## Fase 12 — Despliegue en Raspberry Pi 3B+ (solo cuando se pida explícitamente)

- [ ] Build `linux/arm64`, servicio `systemd`, `FLUX_DATA_DIR` en SSD USB, `--max-old-space-size=256`.
- [ ] Tailscale + `tailscale serve` (HTTPS `*.ts.net`), `FLUX_PUBLIC_ORIGIN`.
- [ ] Timer de `systemd` para `flux:backup` + copia externa.
- [ ] Guía paso a paso en `docs/DEPLOY.md`.

---

## Bitácora

<!-- El agente agrega aquí, por fase: fecha, resumen, desvíos, pendientes. -->

### Fase 0 — 2026-12-15

**Punto de partida real.** El repo tenía la documentación de Flux, `package.json` con las dependencias y
`node_modules`, pero **ni una línea de código**: la app anterior (Expo/Taskman) estaba borrada y el prototipo de Lovable
nunca estuvo versionado aquí. Llegó como carpeta `prototipo/` (ver D-013) y desde ahí se copió a `src/`.

**Mapa del prototipo → pantallas de SPEC §11**

| Prototipo (`prototipo/src`)                                                                      | Destino                                           | Qué se hace                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `styles.css` (noir, `@theme inline`, `--heat-0..4`, utilidades `glass*`, keyframes de swipe)     | design system                                     | **Reutilizar.** Es la fuente de verdad visual. Se le añadieron los `@import` de `@fontsource`. Los `--neon-*` se retiran por pantalla (D-017).                                  |
| `routes/__root.tsx` (shell, 404, error boundary)                                                 | shell de la app                                   | **Adaptar.** `lang="es"`, textos en español, sin Google Fonts ni `og:image` de Lovable, sin `QueryClientProvider`, `reportError` propio.                                        |
| `routes/index.tsx` → `TodayDeck` + `SwipeCard` + `HintBadge`                                     | §11.7 Revisión rápida (`/revision`)               | **Adaptar** en la Fase 5: la mecánica de mazo y los umbrales de swipe se conservan; la lógica pasa a un reducer puro con tests.                                                 |
| `routes/index.tsx` → hero de "Tu ritmo de hoy" (% y barra)                                       | §11.1 Hoy (`/`)                                   | **Reemplazar** en la Fase 3 por anillo de puntaje, racha, chip de reserva y rutinas.                                                                                            |
| `routes/index.tsx` → `CalendarView` + `TimelineRow` + `StatusGlyph`                              | §11.3 Tareas (`/tareas`) y línea de tiempo de Hoy | **Adaptar** en la Fase 5 (hoy usa fechas UTC y no tiene plazos).                                                                                                                |
| `routes/index.tsx` → `RoutinesView` (racha actual/mejor, chips, heatmap, lista de hoy, rituales) | §11.2 Hábitos (`/habitos`)                        | **Adaptar** en la Fase 3: la estructura sirve tal cual; los datos pasan a venir del dominio y Dexie.                                                                            |
| `routes/index.tsx` → `SearchView`, `FilterChip`, `ResultRow`                                     | §11.3 (búsqueda dentro de Tareas)                 | **Adaptar**, sin pestaña propia: la navegación de 5 pestañas del SPEC es Hoy · Hábitos · Tareas · Progreso · Finanzas.                                                          |
| `routes/index.tsx` → `ProfileView`, `StatCard`                                                   | §11.6 Ajustes (`/ajustes`)                        | **Reemplazar** (el SPEC no tiene perfil de usuario; los ajustes se abren desde la cabecera).                                                                                    |
| `routes/index.tsx` → `BottomNav`, `NavBtn`                                                       | `AppShell` (Fase 3)                               | **Adaptar**: mismas formas, otras 5 pestañas, safe areas y objetivos ≥ 44 px.                                                                                                   |
| `routes/index.tsx` → `Sheet`, `TaskDetail`, `CreateTaskSheet`                                    | §11.3 hoja de detalle y captura rápida            | **Reemplazar** por `vaul` + captura rápida con tokens (`domain/quickAdd.ts`). Sin notas en tareas (D-011).                                                                      |
| `routes/index.tsx` → `FocusTimer`                                                                | §11.8 Temporizador de enfoque                     | **Adaptar** en la Fase 5 (debe sobrevivir al cierre de la app).                                                                                                                 |
| `routes/index.tsx` → `VoiceNote`                                                                 | —                                                 | **Eliminar.** No está en el SPEC.                                                                                                                                               |
| `routes/index.tsx` → iconos SVG inline (16)                                                      | `components/ui`                                   | **Reutilizar** los que hagan falta; el resto, `lucide-react`.                                                                                                                   |
| `components/habit-heatmap.tsx`                                                                   | heatmap de §11.1/§11.2                            | **Adaptar.** Ya corregido el formateo de fecha (`timeZone: "UTC"`) y el `aria-label`. En la Fase 3 pasa a recibir `DayScore[]`, con descanso, caída no cubierta y scroll a hoy. |
| `lib/mock-data.ts` (`CATEGORIES`, `TASKS`, `ROUTINES`, `HABITS`, `buildHabitHistory`, `USER`)    | `data/seed.ts`                                    | **Eliminar** al final de la Fase 2. Las 5 categorías de tareas se conservan como semilla.                                                                                       |
| `lib/task-utils.ts`                                                                              | —                                                 | **Reconstruido** (venía con el contenido de `utils.ts`). Provisional hasta la Fase 2.                                                                                           |
| `lib/utils.ts` (`cn`)                                                                            | `lib/utils.ts`                                    | **Reutilizar** tal cual.                                                                                                                                                        |
| `lib/error-capture.ts`, `lib/error-page.ts`                                                      | igual                                             | **Reutilizar**; `error-page.ts` traducido y en paleta noir.                                                                                                                     |
| `lib/lovable-error.ts` / `reportLovableError`                                                    | `lib/report-error.ts`                             | **Eliminado.** Sustituido por `reportError` (consola; `/api/client-errors` en la Fase 6).                                                                                       |
| `server.ts` (normaliza los 500 que h3 se traga)                                                  | `src/server.ts`                                   | **Reutilizar.**                                                                                                                                                                 |
| `start.ts`                                                                                       | `src/start.tsx`                                   | **Adaptar**: `defaultSsr: false` conservando el middleware de errores.                                                                                                          |
| `hooks/use-mobile.tsx`                                                                           | —                                                 | **Eliminar** en la Fase 3 (la app es mobile-first; no hace falta el breakpoint).                                                                                                |
| `vite.config.ts` (preset de Lovable), `AGENTS.md`, `.lovable/`, `bun.lock`, `bunfig.toml`        | —                                                 | **Eliminado.** `vite.config.ts` explícito (D-015).                                                                                                                              |

**Contradicciones y huecos encontrados**

- El PLAN y ARCHITECTURE daban por hecho que el prototipo estaba en el repo. No lo estaba (D-013).
- El export de Lovable está incompleto: faltan `lovable-error-reporting.ts`, `components/ui/*` y
  `habit-day-popover.tsx`; con esos imports rotos el prototipo no compilaba tal cual.
- El prototipo usa `@tanstack/react-query`, `bun` y Nitro v3 beta con destino Cloudflare; el repo de Flux usa `pnpm`,
  `nitropack@2.14.0` y no necesita Query (D-014, D-015).
- ARCHITECTURE menciona `.output/server/index.mjs`; con esta versión de Start el build produce `dist/client` y
  `dist/server`. Se resuelve en la Fase 6 (D-015).
- `recharts` pasa de `^2.15.4` (prototipo) a `3.11.3` (Flux): la API de los gráficos cambia, se verifica en la Fase 9.
- `zod` pasa de v3 a v4: `schemas.ts` se escribe directamente con la API de v4.
- El prototipo trabaja en UTC (`toISOString().slice(0, 10)`): eliminado en todo `src/` y bloqueado con una regla de
  ESLint (`no-restricted-syntax`) y la prueba `tests/date-rules.test.ts`.

**Hecho**

- `src/` en la raíz a partir de `prototipo/src`; `prototipo/` en `.gitignore` como referencia.
- Fuera Lovable: preset de Vite, `reportLovableError`, `og:image`/`twitter:image`, `AGENTS.md`, `.lovable/`.
- `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `.prettierignore` y `vitest.config.ts` propios.
- `typescript` fijado en 6.0.3 porque typescript-eslint no arranca con TS 7 (D-018); fuera `vite-tsconfig-paths`
  (Vite 8 resuelve los paths de forma nativa, D-019).
- Español: `<html lang="es">`, 404, error boundary, `error-page.ts`, `aria-label` del heatmap.
- Fuentes autoalojadas con `@fontsource` (Major Mono Display, VT323, JetBrains Mono 400–700, subconjunto latin).
- `defaultSsr: false` en `src/start.tsx`, conservando el middleware que captura errores de SSR.
- Vitest con dos proyectos (`domain` en node, `ui` en jsdom) y umbral de cobertura del 90 % sobre `src/domain`.
- Guardia de fechas: regla de ESLint + `tests/date-rules.test.ts`.
- Heatmap: fechas formateadas con `timeZone: "UTC"`.

**Pendiente / desvíos**

- `build` es solo `vite build` hasta que exista `scripts/build-sw.ts` (Fase 7).
- `CalendarView` sigue mezclando partes UTC con `getDate()` local: se corrige al reescribir Tareas (Fase 5).
- `src/components/ui/` está vacío: los primitivos de shadcn se añaden cuando cada pantalla los pida.
- `src/hooks/use-mobile.tsx` eliminado ya en esta fase: no tenía usos y rompía la regla `react-hooks/set-state-in-effect`.
- El guard de hidratación (`mounted`) de `index.tsx` se quitó: con `defaultSsr: false` la ruta solo renderiza en cliente.

### Fase 1 — Dominio puro · 2026-12-15

**Hecho**

- Doce módulos en `src/domain/`: `time`, `ids`, `schemas`, `habits`, `scoring`, `streaks`, `rewards`, `tasks`,
  `quickAdd`, `money`, `reminders`, `summaries`. Ninguno importa React, Dexie ni servidor, y ninguno lee el reloj.
- `time.ts` es el único que construye instantes, siempre con `TZDate.tz(tz, partes…)` (D-020). `LogicalDate` es un tipo
  marcado que solo él puede crear (D-021).
- `scoring.ts` implementa la tabla de SPEC §5.1 tal cual: un hábito malo resta `peso × unidades` solo por las unidades
  **no cubiertas**, y en descansos o días no debidos el esperado es 0 (el bonus no infla el porcentaje).
- `rewards.ts`: grants con id determinista `grant:{rewardId}:{weekId}` e idempotentes; el saldo sale de rehacer el
  ledger aplicando el tope de reserva, informando lo que se pierde y dejando ver un saldo negativo.
- 250 tests en 15 archivos. Reproducen con los números exactos los días A/B/C y la semana de SPEC §5.3, los cinco casos
  de recompensas de §6.4 y los casos de §13 que tocan al dominio (1–7, 9, 11–13).
- Cobertura de `src/domain`: **95,0 % sentencias · 86,3 % ramas · 97,6 % funciones · 99,0 % líneas** (D-022).
- `tests/domain-purity.test.ts` vigila la regla 1 de CLAUDE.md de forma automática (D-024).
- `typecheck`, `lint`, `test` y `build` en verde.

**Decisiones y hallazgos**

- Bug real de `@date-fns/tz`: `new TZDate(string, tz)` lee el string en la zona del sistema. Documentado en D-020.
- Reglas de desempate de la captura rápida que el SPEC no fijaba (D-023).
- `tests/date-rules.test.ts` exime ahora a `src/domain/__tests__/time.test.ts`, que usa el antipatrón a propósito para
  contrastar la fecha lógica con la UTC.

**Pendiente / desvíos**

- `summaries.ts` redacta los textos en español definitivos; si en las Fases 8 y 9 la UI pide otro tono, se ajustan ahí.
- Los esquemas de zod todavía no se usan para validar en los bordes (entrada del servidor y de importación): eso llega
  con las Fases 6 y 11.
- `projection()` solo proyecta el porcentaje semanal; la variante "qué falta para la siguiente recompensa" la resuelve
  `nextTier()` y se compone en la UI de la Fase 4.

### Fase 2 — Persistencia local · 2026-12-15

**Hecho**

- `src/data/db.ts`: Dexie 4 con el esquema de ARCHITECTURE §4.5, más `outbox` y `meta`. Instancia única conmutable
  (`setDatabase`) para que los tests usen la suya.
- `src/data/repos/`: `settings`, `categories`, `routines`, `habits`, `logs`, `restDays`, `rewards`, `tasks`, `finance`.
  Toda escritura pasa por `base.ts`, que guarda el registro y encola su snapshot **en la misma transacción**
  (ARCHITECTURE §5.1), con soft delete y deshacer en todo.
- El outbox coalesce por `table+recordId` y `acknowledge` solo borra lo que no se volvió a tocar mientras viajaba.
- Reglas del SPEC que viven en los repos: versionado de hábitos al cambiar frecuencia/medida/dificultad (y "aplicar
  también al pasado"), cupo mensual de descansos, caída cubierta con la reserva (registro + `redeem` en una
  transacción, y al borrar la caída se borra el uso), cierre semanal idempotente.
- `src/data/hooks/`: `useSettings`, `useTimeSettings`, `useToday`, `useNow`, `useHabits`, `useActiveHabits`,
  `useHabitsForDay`, `useDayScore`, `useDayScores`, `useHabitDayScores`, `useWeekScore`, `useGlobalStreak`,
  `useHabitStreak`, `useQuitMetrics`, `useRestDays`, `useTasks`, `useTaskViews`, `useCategories`, `useRoutines`,
  `useRewards`, `useRewardStates`, `useRewardBalance`, `useReserveForHabit`, `useLedger`, `useAccounts`,
  `useAccountBalances`, `useTotalBalance`, `useMonthFinance`, `useSyncStatus`.
- `src/data/seed.ts`: ajustes, 5 categorías, 3 rutinas, 12 categorías de finanzas, los 4 hábitos del SPEC §3.3 y la
  recompensa "Cigarrillo"; fixture de desarrollo determinista con 120 días de historia generada con el dominio.
- `src/data/bootstrap.ts`: siembra al abrir, sin bloquear la UI; el fixture solo en `dev`.
- La UI ya no usa datos simulados: `src/lib/mock-data.ts` **borrado**, `index.tsx` reescrito sobre los hooks y el
  heatmap reconstruido sobre `DayScore[]` del dominio (incluye días de descanso y caídas).
- 303 tests (19 archivos): repos con `fake-indexeddb`, recompensas, siembra y 11 tests de hooks y heatmap en jsdom,
  entre ellos el cambio de día al cruzar la hora de corte.
- `typecheck`, `lint`, `test` y `build` en verde; `vite dev` sirve la ruta sin errores.

**Decisiones**

- D-025 (`indexedDB` global en los tests), D-026 (reloj como store externo), D-027 (el tope solo recorta grants),
  D-028 (ES2023), D-029 (fuera notas de tareas y nota de voz).

**Pendiente / desvíos**

- El prototipo aún se ve igual (paleta `--neon-*`): el rediseño noir pantalla por pantalla llega en las Fases 3 a 5
  (D-017). Hoy ya muestra los hábitos del día y el puntaje real, pero no el mazo ni el anillo definitivos.
- Faltan por conectar a la UI las pantallas de Recompensas y Finanzas (Fases 4 y 10); sus hooks ya existen y se ven
  resumidos en el perfil.
- `useSyncStatus` solo informa del outbox: el motor de sync y `lastSyncAt`/`lastSyncError` llegan en la Fase 6.
- "Funciona con la red desactivada" es estructuralmente cierto (la app no hace ninguna petición todavía); queda
  verificarlo en el teléfono en la lista final.


### Fase 3 — 2026-12-15

**Hecho.** `AppShell` (cabecera con la fecha lógica, aviso "aún cuenta como ayer" antes del corte, racha global, chip de
reserva, anillo de puntaje que muestra "—" cuando no hay hábitos activos, menú con Rutinas / Recompensas / Ajustes) y
navegación inferior de 5 pestañas con safe areas. Hoy (`/`) reescrito según SPEC §11.1: rutina del bloque actual
primero, resto de hábitos agrupados por rutina, fila compacta de hábitos malos con días limpios y "Registrar caída",
tareas de hoy (lista simple; la pantalla llega en la Fase 5), botón de Revisión rápida (placeholder de mazo) y hoja
"Añadir". Registro por toque y por mantener presionado (`HabitCheck` + `HabitLogSheet` con valor y día, sin días
futuros), caída con stepper y cobertura de reserva, y día de descanso con cupo mensual y aviso de que los hábitos malos
siguen contando. `/habitos` con heatmap de 17 semanas, resumen de la semana con lo que falta para el umbral y los tiers
próximos, y listas de hábitos buenos y malos; `/habitos/$id` con estadísticas, heatmap propio, cumplimiento por día de
la semana, historial de registros con deshacer, editar, archivar y eliminar con confirmación. `/rutinas` con CRUD y
reordenar (asa de arrastre + botones). El heatmap nuevo (`components/heatmap/Heatmap.tsx` + `DayDetail.tsx`) sustituye a
`components/habit-heatmap.tsx`, que se eliminó. `__root.tsx` monta la siembra y el `Toaster`.

**Decisiones.** D-030 (lista reordenable propia, sin `@use-gesture/react`), D-031 (el descanso se anuncia aunque no haya
hábitos debidos), D-032 (arranque y avisos en la raíz). Hooks nuevos: `useWeekProjection`, `useHabitRate`,
`useWeekdayPerformance`.

**Estado.** `typecheck`, `lint` y `build` en verde; 316 tests en 21 archivos (13 nuevos de UI: heatmap, registro por
toque y mantener, cupo de descanso, lista reordenable).

**Pendiente.** Las tareas de Hoy son una lista simple y Revisión rápida es un placeholder hasta la Fase 5; la reserva
muestra el saldo real pero su CRUD y el cierre semanal llegan en la Fase 4. Falta la verificación a mano en el teléfono
de los casos SPEC §13 (1, 5, 6, 7, 11).

### Fase 4 — 2026-12-15

**Hecho.** Cierre semanal en el cliente (`src/data/weeklyClose.ts` + `useWeeklyClose`): se ejecuta al abrir la app y al
cambiar el día lógico, cierra en orden todas las semanas que pasaron con la app cerrada y es idempotente gracias al id
determinista del grant. La hoja de cierre (`WeekCloseSheet`) sale una sola vez por semana nueva, con el porcentaje, lo
ganado, la reserva resultante y lo que se perdió por tope. Pantalla `/recompensas` con saldo grande (negativo en rojo y
"debes N"), escalones y tope, proyección "con el ritmo de hoy" y cuánto falta para el siguiente escalón, uso manual
("Usar 1") con deshacer, historial del ledger, y CRUD completo (`RewardFormSheet`: nombre, unidad, escalones, tope,
hábito vinculado y saldo inicial). La tarjeta "Esta semana" de `/habitos` ya muestra el progreso hacia cada escalón.
Editar el pasado recalcula el grant de esa semana desde los cuatro puntos de escritura de registros.

**Decisiones.** D-033 (el cierre vive en la capa de datos y guarda `lastClosedWeek` / `pendingCloseSummary` en `meta`),
D-034 (`recloseWeekOf` tras editar el pasado).

**Estado.** `typecheck`, `lint` y `build` en verde; 327 tests en 23 archivos. Los tres ejemplos del SPEC §6.4 son tests
(`src/data/__tests__/weeklyClose.test.ts`), incluido "reabrir la app el lunes cinco veces no duplica el grant".

**Pendiente.** La notificación de cierre (SPEC §9) llega en la Fase 8; el cierre en el servidor, en la Fase 7.

### Fase 5 — 2026-12-15

**Hecho.** `/tareas` con captura rápida (chips de los tokens reconocidos y aviso de lo que no se entendió), los cuatro
segmentos del SPEC §8.3 (Hoy, Próximas con agenda de 7 días y "Más adelante", Bandeja, Hechas con buscador y reabrir) y
hoja de detalle con plazo, hora, estimación, prioridad, categoría, subtareas y acciones (empezar con temporizador,
mañana, completar, descartar, eliminar), todas con deshacer. Filas con deslizamiento horizontal (→ completar, ←
mañana) usando los umbrales del SPEC §11.7 y vibración al confirmar. Hoy muestra las tareas del día como línea de
tiempo (con hora) más la lista por prioridad, con las vencidas marcadas. Sugerencia "¿Se repite? Créalo como hábito"
que abre el formulario de hábito con el título. `/revision`: mazo con tres tarjetas, arrastre en cuatro direcciones con
etiqueta y tinte, rotación proporcional (máx. 14°), botones equivalentes, deshacer por toast y botón "Deshacer último",
y pantalla final con el puntaje del día. Temporizador de enfoque persistido en `meta.focusTimer`, visible sobre la
navegación, con pausar, reanudar, terminar y registro al acabar (minutos en un hábito, "¿completaste la tarea?" en una
tarea).

**Decisiones.** D-035 (el mazo se arma al entrar y vive en un reducer hijo), D-036 (gestos con Pointer Events y
`prefers-reduced-motion` en los keyframes), D-037 (el temporizador guarda instantes).

**Estado.** `typecheck`, `lint` y `build` en verde; 352 tests en 26 archivos. Nuevos módulos de dominio con tests:
`src/domain/deck.ts` (orden del mazo, gestos habilitados, saltar y deshacer) y `src/domain/timer.ts`. Cobertura del
dominio: 95,41 % sentencias / 87,39 % ramas / 97,81 % funciones / 99,16 % líneas.

**Pendiente.** Verificar a mano en 390×844 con emulación táctil que un mazo de 10 elementos se vacía solo con gestos y
que cada acción se deshace.

### Fase 6 — 2026-12-15

**Hecho.** Servidor propio completo: `src/server/env.ts` (zod, no arranca en producción sin `FLUX_PASSWORD_HASH`),
`.env.example`, logger JSON lines con rotación, SQLite con WAL y migraciones al arrancar, y los scripts
`flux:hash-password`, `flux:vapid`, `flux:backup` y `start`. Autenticación de usuario único con scrypt, sesión en
cookie `flux_session` con renovación deslizante, límite de 5 intentos por IP con espera exponencial y cabecera
`X-Flux: 1` obligatoria en todo lo que modifica. `POST /api/sync` implementa el protocolo LWW de ARCHITECTURE §5.2
(validación por tabla, upsert por `updatedAt`, `rev` global, paginación con `hasMore`), más `/api/health`,
`/api/auth/*`, `/api/export`, `/api/import` (reemplazo completo) y `/api/client-errors` con deduplicación y tope por
hora. En el cliente: motor de sync (`src/data/sync.ts`) con empuje del outbox, aplicación sin reencolar, respeto por lo
local pendiente y cursor `rev`; disparadores (abrir, `online`, `visibilitychange`, 2 s tras escribir, cada 60 s) con
backoff de 2 s a 5 min; `useSyncStatus` con estado real, `/login`, banner "Inicia sesión para sincronizar" que no
bloquea nada, y Ajustes con estado de sync, exportar, importar y borrar datos locales. `reportError` ahora encola en
IndexedDB y envía a `/api/client-errors`.

**Decisiones.** D-038 (las rutas `/api/*` las resuelve el entry, porque esta versión de Start no tiene rutas de
servidor por archivo), D-039 (Nitro no participa: `scripts/serve.mjs` sirve la build sobre `node:http`), D-040 (tablas
espejo con el registro en JSON y `rev` indexado), D-041 (el cierre semanal del servidor corre tras cada sync).

**Estado.** `typecheck`, `lint` y `build` en verde; 396 tests en 31 archivos (35 nuevos de servidor y sync: handler con
SQLite en memoria, auth con rate limit y renovación, rutas de la API, motor de sync contra el handler real y cierre
semanal idempotente). Comprobado a mano con el servidor compilado en el puerto 3177: `/api/health`, login correcto e
incorrecto, `/api/sync` con cookie subiendo un registro, `/api/export` devolviéndolo, 401 sin sesión y los assets
servidos con `cache-control: immutable`.

**Pendiente.** La aceptación con dos perfiles de navegador queda para la verificación manual. Background Sync en el
service worker llega con la PWA (Fase 7) y el scheduler de avisos, en la Fase 8.

### Fase 7 — 2026-12-15

**Hecho.** `public/manifest.webmanifest` con nombre, `start_url`, `display: standalone`, colores del design system
(`#070707`, el negro real de `oklch(0.07 0 0)`) y los cuatro atajos; iconos generados con `scripts/gen-icons.ts`
(monograma "f" con el punto de acento, 192, 512 y maskable con 20 % de margen). Service worker propio
(`src/pwa/sw.ts`): navegaciones con red primero y 3 s de margen antes de caer al shell cacheado, `/assets`, iconos y
fuentes con caché primero, `/api/*` siempre por red, limpieza de cachés viejas al activar y página mínima de respaldo.
`scripts/build-sw.ts` lo compila con esbuild dentro de `pnpm build` y calcula la versión por hash del contenido. El
registro (`src/pwa/register.ts`) solo actúa en producción o con `VITE_ENABLE_SW=1`, avisa con un toast "Nueva versión
disponible · Actualizar" que hace `SKIP_WAITING` y recarga, y escucha el mensaje de Background Sync para disparar el
motor de sync. Prompt de instalación propio (`src/pwa/install.ts`) y tarjeta "La app" en Ajustes con instalar,
`storage.persist()` y el espacio ocupado. Atajos funcionando: `/tareas?nueva=1` enfoca la captura rápida y `/?caida=1`
abre la hoja de caída. CSS de app nativa: `overscroll-behavior: none`, sin resaltado de toque, `touch-action:
manipulation`, `user-select: none` en controles y campos con 16 px mínimo.

**Decisiones.** D-042 (SW propio con esbuild en vez de `vite-plugin-pwa`), D-043 (el Background Sync avisa a la app en
lugar de escribir en Dexie desde el worker).

**Estado.** `typecheck`, `lint`, 400 tests en 32 archivos y `pnpm build` en verde (la build genera `sw.js` con 32
recursos en precache). Comprobado con el servidor en el puerto 3178: manifest, `sw.js`, iconos y la ruta del atajo se
sirven con el tipo correcto, y el shell lleva `theme-color` y el enlace al manifest.

**Pendiente.** Lighthouse y la prueba real de instalación y modo avión quedan para la verificación manual en el
teléfono.

### Fase 8 — 2026-12-15

**Hecho.** Web Push completo de punta a punta. Servidor: `src/server/push.ts` (suscripciones, envío con VAPID y
limpieza automática de las que devuelven 404/410), `src/server/scheduler.ts` (tick alineado al minuto que decide con
el dominio puro, respeta las horas de silencio y la ventana de 10 min, y no repite nada gracias a la clave en
`notification_log`), `src/server/notificationActions.ts` (las acciones de la notificación escriben en el servidor) y
las rutas `/api/push/key`, `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test` y
`/api/notifications/action`. El service worker muestra el aviso, abre la pantalla que toca reutilizando la ventana
existente y manda las acciones. Cliente: `src/pwa/notifications.ts` y la tarjeta "Notificaciones" de Ajustes, con el
permiso pedido **solo al tocar el botón**, interruptores y horas de los cinco resúmenes, horas de silencio y botón de
prueba. Recordatorios por hábito en el formulario (hora, días y "solo si vas con retraso" cuando la meta es por
semana) y recordatorio por tarea en su detalle.

**Decisiones.** D-044 (las acciones las escribe el servidor), D-045 (el scheduler vive en el proceso del servidor),
D-046 (`web-push` 4 es ESM sin default).

**Estado.** `typecheck`, `lint`, 420 tests en 34 archivos y `pnpm build` en verde. El criterio de aceptación está
cubierto por `src/server/__tests__/scheduler.test.ts`: recorre del lunes 2026-12-07 al domingo 13 minuto a minuto
(~10 000 ticks) y comprueba la lista exacta de avisos — se salta el martes porque el hábito ya estaba cumplido y el
miércoles por ser día de descanso, siete resúmenes diarios, la previa solo el domingo, el cierre solo el lunes, nada
repetido —, más el mensual del día 1, las horas de silencio, la recuperación tras un apagón (18:08 sí, 18:20 no),
`onlyIfBehind`, el aviso de tarea con "Hecha", y el "En 1 h" que se reprograma una sola vez. Verificado también
contra el servidor compilado con claves VAPID reales: `/api/health` responde `push: true`, la suscripción se guarda y
el envío de prueba a un endpoint falso de FCM recibió un 410 auténtico y borró la suscripción sola.

### Fase 9 — 2026-12-15

**Hecho.** `/progreso` con los cuatro gráficos de recharts en `src/components/progress/Charts.tsx`, solo con tokens
del design system y con un tooltip propio (mono y plano) en lugar del de la librería: puntaje diario de 30 días
(línea que se corta en los días sin hábitos activos en vez de dibujar un cero), puntaje semanal de 12 semanas
(barras, verdes al llegar al umbral), unidades por semana de cada hábito malo (cubiertas apiladas con las no
cubiertas, más la línea de ganadas) y tareas completadas por semana. Debajo, la tasa por hábito de los últimos 90
días con racha y el día de la semana en que flojea, y las métricas de SPEC §6.3 por hábito malo. Las tres pantallas
de resumen (`/resumen/dia/$fecha`, `/resumen/semana/$semana`, `/resumen/mes/$mes`) comparten marco, muestran el mismo
texto que llevaría la notificación y navegan al periodo anterior y al siguiente sin pasar del actual.

**Decisiones.** D-047 (una consulta viva y una función pura `buildProgress`), D-048 (las semanas flojas se apagan, no
se vuelven rojas).

**Estado.** `typecheck`, `lint`, 429 tests en 35 archivos y `pnpm build` en verde. El criterio de aceptación lo
cubre `src/data/__tests__/summaries.test.tsx`: sobre el fixture de desarrollo (120 días) compara lo que devuelven los
hooks de las pantallas con `dailySummary`, `weeklyClose`, `monthlySummary`, `weeklyPreview`, `dayScores`, `weekScore`
y `fulfillmentRate` calculados aparte, y comprueba que las unidades de los hábitos malos cuadran con sus registros.
Las cuatro rutas responden 200 en el servidor compilado.

### Fase 10 — 2026-12-15

**Hecho.** `/finanzas` completa: tarjetas de cuentas con saldo y total, selector de mes (que no pasa del actual),
resumen de ingresos, egresos y neto, egresos por categoría en barras horizontales y movimientos agrupados por día
con su neto, cada uno editable al tocarlo y con deshacer al borrar. La alta rápida (`QuickEntrySheet`) tiene teclado
numérico de 14 teclas, los tres tipos de movimiento, chips de cuenta y categoría y fecha de hoy por defecto: egreso
típico en tres toques (importe, categoría, Guardar). Altas y ediciones de cuenta en `AccountFormSheet`. El atajo
`/finanzas?nuevo=1` del manifest abre la hoja al arrancar. Las finanzas ya entraban en el resumen mensual desde la
Fase 1 (`monthlySummary().finance`) y ahora se ven también en `/resumen/mes/$mes`.

**Decisiones.** D-049 (el teclado compone centavos enteros), D-050 (las cuentas se editan desde su fila).

**Estado.** `typecheck`, `lint`, 436 tests en 36 archivos y `pnpm build` en verde. El criterio de aceptación lo cubre
`src/data/__tests__/finance.test.tsx`: una transferencia mueve dinero entre cuentas sin cambiar el total, los saldos
de los hooks de la pantalla son exactamente los de `accountBalance`/`totalBalance`, el resumen del mes coincide con
`monthTotals` e ignora las transferencias, los egresos por categoría suman el egreso total y lo tecleado llega a la
base como entero. Las dos rutas responden 200 en el servidor compilado.

### Fase 11 — 2026-12-15

**Hecho.** Onboarding `/bienvenida` en seis pasos (nombre, hora de corte y zona, hábitos iniciales con interruptor,
tiers y tope de la recompensa, moneda y cuentas, permiso de notificaciones), saltable y retomable desde Ajustes;
una instalación nueva llega ahí sola. Ajustes completos según SPEC §11.6. Exportar JSON (`flux-backup-FECHA.json`) y
CSV de registros, tareas y movimientos (separador `;` y BOM, para que una hoja de cálculo en español los abra bien);
importar exige escribir REEMPLAZAR. Casos borde de §13.14 en tests de UI (nombres kilométricos, cero elementos, 50
tareas, 120 celdas de heatmap, objetivos táctiles de 44 px). Rendimiento del heatmap medido: 3,2 ms de mediana para
120 días con 8 hábitos, ~13 ms con la CPU ×4 más lenta, frente al presupuesto de 30 ms; el test lo vigila y además
comprueba que no escale de forma cuadrática. Smoke de Playwright en viewport de Pixel 7 contra la app compilada y su
servidor. README reescrito: cómo correr, scripts, variables, contraseña, VAPID, instalación en Android y lista de
verificación manual.

**Tres bugs que solo salieron al correr la app de verdad.** D-051: el service worker recargaba la página en su
primera instalación y dejaba la base a medio sembrar. D-052: los atajos del manifest llegaban como número y no
abrían nada. D-053: un toque en un hábito de duración registraba 1 en vez de la meta, así que no se marcaba. Los
tres están arreglados y cubiertos.

**Y uno peor, de repositorio.** D-054: la regla `data/` del `.gitignore` también excluía `src/data/`, así que toda la
capa de datos del cliente llevaba sin commitearse desde la Fase 2. Ahora la regla es `/data/` y los 36 archivos
entran en este commit.

**Estado.** `typecheck`, `lint`, 444 tests en 38 archivos, `pnpm build` y `pnpm e2e` en verde.
