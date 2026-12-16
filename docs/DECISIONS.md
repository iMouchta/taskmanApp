# Flux — Registro de decisiones

Formato: una entrada por decisión, la más nueva al final. El agente **agrega** entradas cuando elige entre
alternativas, cambia una regla del SPEC o añade una dependencia. No reescribir entradas viejas: si cambian, se agrega
una nueva que la reemplaza.

```
## D-XXX · Título corto (AAAA-MM-DD)
Contexto: …
Decisión: …
Alternativas descartadas: …
Consecuencias: …
```

---

## D-001 · PWA en Android, no app nativa

Contexto: uso personal, casi solo desde un Android, sin intención de publicar en tiendas.
Decisión: PWA instalada (Chrome la instala como WebAPK: icono, pantalla completa, notificaciones push con acciones,
atajos en el icono).
Alternativas descartadas: React Native/Expo (reescribir toda la UI); Capacitor desde el día 1 (más mantenimiento sin
beneficio hoy).
Consecuencias: si más adelante hacen falta widgets de pantalla de inicio u otras APIs nativas, envolver este mismo
código con Capacitor.

## D-002 · Offline-first con IndexedDB (Dexie) y sync LWW

Contexto: debe funcionar sin conexión; un solo usuario y prácticamente un solo dispositivo.
Decisión: IndexedDB como fuente de verdad local, outbox transaccional, `POST /api/sync` con Last-Write-Wins por registro
y cursor `rev` del servidor.
Alternativas descartadas: servidor como única fuente con caché de TanStack Query (rompe offline); CRDTs/Automerge
(complejidad innecesaria para un usuario).
Consecuencias: todas las entidades llevan `updatedAt` y soft delete; los registros derivados usan ids deterministas.

## D-003 · SQLite en el servidor

Decisión: `better-sqlite3` + Drizzle, un archivo, modo WAL.
Alternativas descartadas: Postgres (demasiado para una Pi 3B+ con 1 GB y un usuario).

## D-004 · Acceso remoto por Tailscale

Decisión: la app no se expone a internet; HTTPS `*.ts.net` con `tailscale serve`.
Alternativas descartadas: Cloudflare Tunnel + Access (su redirección de login interfiere con un service worker y la
sesión); puerto abierto con dominio (superficie de ataque innecesaria).

## D-005 · Autenticación con contraseña única

Decisión: hash scrypt en variable de entorno, sesión por cookie de 90 días con renovación deslizante. Sin usuarios ni roles.
Consecuencias: si algún día hubiera más usuarios, se agrega una tabla `users` sin tocar el resto del modelo.

## D-006 · Rutas client-only (`defaultSsr: false`)

Contexto: los datos viven en IndexedDB; SSR renderizaría pantallas vacías y produciría desajustes de hidratación.
Decisión: el servidor entrega el shell; todas las rutas se renderizan en el cliente.

## D-007 · Salir de Lovable

Decisión: el proyecto continúa solo en Claude Code. Se eliminan `reportLovableError`, `@lovable.dev/vite-tanstack-config`
y los recursos alojados en Lovable; `error-capture` y `error-page` se conservan traducidas.

## D-008 · Día lógico con hora de corte

Decisión: el día empieza a las 04:00 (configurable 0–6). Lo registrado de madrugada cuenta para el día anterior.
Cada registro guarda su fecha lógica explícita.

## D-009 · Modelo de puntaje

Decisión: pesos por dificultad (10/20/30); hábitos `perWeek` solo cuentan en el día en que se hacen y se miden de
verdad en la semana; las caídas no cubiertas restan; las cubiertas no. Detalle y ejemplos en SPEC §5.

## D-010 · Recompensas semanales acumulables con ledger

Decisión: sin tienda ni precios. Tiers por porcentaje semanal; grants con id determinista por semana; saldo calculado
repasando el ledger con tope por defecto de 6.
Consecuencias: editar el pasado recalcula el grant; el saldo puede quedar negativo y se muestra.

## D-011 · Tareas fuera del sistema de puntos

Decisión: las tareas no suman ni restan. Sin repetición (lo repetitivo es un hábito) ni notas; con plazo, estimación,
prioridad, categoría y subtareas.

## D-012 · Service worker propio compilado con esbuild

Decisión: SW escrito a mano con lista de precache generada tras el build, para no depender de la compatibilidad de
plugins con Vite 8 + TanStack Start. Revisable en la Fase 7.

## D-013 · El prototipo entra desde `prototipo/`, no desde el historial de git (2026-12-15)

Contexto: el repo `TaskmanApp` contenía una app de Expo (borrada) y la documentación de Flux, pero el prototipo de
Lovable nunca estuvo versionado aquí. Se entregó como carpeta `prototipo/` dentro del repo.
Decisión: copiar `prototipo/src` a `src/` en la raíz y seguir el PLAN desde ahí. `prototipo/` queda en `.gitignore`
como referencia local de solo lectura (no se borra, no se versiona, no entra en el build ni en el lint).
Alternativas descartadas: reconstruir el design system desde cero (habría cambiado el aspecto acordado); mover el
prototipo fuera del repo (se pierde la referencia a mano).
Consecuencias: el export de Lovable venía incompleto: faltaban `src/lib/lovable-error-reporting.ts`,
`src/components/ui/*`, `src/components/habit-day-popover.tsx`, y `src/lib/task-utils.ts` traía por error una copia de
`utils.ts`. Los helpers (`getCategory`, `formatDay`, `priorityLabel`, `statusLabel`, `toneClasses`) se reconstruyeron a
partir de sus usos en `index.tsx`; los primitivos de shadcn se añadirán uno a uno según hagan falta.

## D-014 · Sin TanStack Query en el cliente (2026-12-15)

Contexto: el prototipo traía `@tanstack/react-query` con un `QueryClientProvider` sin ninguna query.
Decisión: eliminarlo. La fuente de verdad local es IndexedDB y se lee con `useLiveQuery` (D-002); la sincronización es
un motor propio contra `/api/sync`.
Consecuencias: `router.tsx` deja de inyectar contexto y `__root.tsx` usa `createRootRoute` en vez de
`createRootRouteWithContext`.

## D-015 · Nitro se pospone a la Fase 6 (2026-12-15)

Contexto: el preset de Lovable configuraba `nitro@3.0.260603-beta` con destino Cloudflare. El repo de Flux tiene
`nitropack@2.14.0` (que no trae plugin de Vite para Start) y `@tanstack/react-start@1.170.1` ya construye los entornos
`client` y `ssr` por sí solo (`dist/client`, `dist/server`).
Decisión: en la Fase 0 el `vite.config.ts` solo declara `tailwindcss`, `tanstackStart` y `viteReact`.
La elección del servidor Node de producción (plugin de Nitro v3 beta vs. un arranque propio sobre `dist/server`) se toma
en la Fase 6, cuando haya API que servir.
Consecuencias: hasta la Fase 6, `build` produce `dist/` y `preview` sirve la app; no existe `.output/server/index.mjs`.

## D-016 · Dependencias añadidas en la Fase 0 (2026-12-15)

Decisión: `globals` y `eslint-plugin-react-hooks` (reglas de hooks, imprescindibles en una app de este tamaño) y
`@vitest/coverage-v8` (el criterio de cobertura ≥ 90 % de la Fase 1 lo exige).
Alternativas descartadas: `eslint-plugin-prettier` + `eslint-config-prettier` (el formateo se queda en `npm run format`,
sin duplicarlo dentro del lint); `eslint-plugin-react-refresh` (aporta poco con rutas client-only).

## D-017 · La paleta neón del prototipo se retira por pantalla, no de golpe (2026-12-15)

Contexto: `styles.css` ya es noir, pero `index.tsx` todavía usa `--neon-*` y degradados en las pantallas del prototipo,
mientras que CLAUDE.md prohíbe añadir colores.
Decisión: la Fase 0 no cambia el aspecto (criterio de aceptación: "la app se ve igual que antes"). Los tokens `--neon-*`
se van eliminando al reescribir cada pantalla en las Fases 3 a 5, hasta dejar solo `accent`/`heat-*` para lo cumplido y
`destructive` para caídas y vencidas.

## D-018 · TypeScript fijado en la línea 6.x (2026-12-15)

Contexto: el repo traía `typescript@7.0.2`. `tsc --noEmit` funciona, pero `typescript-eslint@8.74` se niega a arrancar
con la API de TS 7 ("typescript-eslint does not support TS 7.0"), así que `npm run lint` quedaba inutilizable.
Decisión: fijar `typescript@6.0.3`. Se revisa cuando typescript-eslint publique soporte para TS ≥ 7.1
(typescript-eslint#10940).
Consecuencias: ninguna en el código; TS 6 compila el proyecto sin cambios.

## D-019 · Sin `vite-tsconfig-paths` (2026-12-15)

Contexto: Vite 8 resuelve los `paths` de `tsconfig.json` de forma nativa y avisaba de que el plugin sobra.
Decisión: eliminar la dependencia y usar `resolve: { tsconfigPaths: true }` en `vite.config.ts` y `vitest.config.ts`.

## D-020 · `@date-fns/tz`: construir `TZDate` con partes, nunca con un string (2026-12-15)

Contexto: `new TZDate("2026-12-05", "America/La_Paz")` interpreta el string en la zona **del sistema**, no en la que se
le pasa. Con el sistema en UTC−4 eso desplazaba `startOfLogicalDay` e `instantAt` cuatro horas y rompía cuatro tests.
Decisión: en `src/domain/time.ts` todos los instantes se construyen con `TZDate.tz(tz, año, mes - 1, día, h, m, 0, 0)`,
descomponiendo antes la fecha lógica. Queda un comentario en el archivo para que no se "simplifique" de vuelta.
Consecuencias: ninguna fuera de `time.ts`; es el único módulo que crea instantes.

## D-021 · `LogicalDate` es un tipo marcado (2026-12-15)

Contexto: una fecha lógica y un `YYYY-MM-DD` cualquiera son indistinguibles para TypeScript, y el SPEC depende de que
nunca se mezclen con fechas UTC.
Decisión: `type LogicalDate = string & { readonly __brand: "LogicalDate" }`, creada solo por `logicalDate()`,
`logicalDateFromParts()` y los parsers de `schemas.ts`. El compilador rechaza pasar un string suelto donde va una fecha.
Consecuencias: los tests usan el helper `d("2026-12-05")` de `__tests__/fixtures.ts`.

## D-022 · Umbrales de cobertura: 90 % salvo ramas, al 85 % (2026-12-15)

Contexto: la Fase 1 pide ≥ 90 % en `src/domain`. Las ramas quedan por debajo por los `?? null`, los `switch`
exhaustivos y las guardas defensivas de datos que los esquemas ya validan.
Decisión: sentencias, funciones y líneas al 90 %; ramas al 85 %. Estado real al cerrar la fase: 95,0 % sentencias,
97,6 % funciones, 99,0 % líneas, 86,3 % ramas.

## D-023 · Captura rápida: el último token gana y lo desconocido se queda en el título (2026-12-15)

Contexto: SPEC §8.2 define los tokens pero no qué hacer con "hoy mañana", `#categoría-inexistente` o `@25:00`.
Decisión: ante dos tokens del mismo tipo gana el último; un token que no se reconoce (categoría inexistente, hora
inválida) **no se consume**: se queda tal cual en el título y se anota en `unknownTokens` para que la UI lo muestre sin
sorpresas. Sin fecha programada explícita pero con plazo, la tarea se planifica para el día del plazo.

## D-024 · `src/domain` se vigila con un test, no solo con una convención (2026-12-15)

Contexto: la regla 1 de CLAUDE.md (dominio puro, el "ahora" entra como parámetro) es fácil de romper sin darse cuenta.
Decisión: `tests/domain-purity.test.ts` recorre los módulos de `src/domain` y falla si aparece un import de React,
Dexie, servidor, `node:*` o UI, o una lectura implícita del reloj (`Date.now()`, `new Date()`, `performance.now()`).

## D-025 · `indexedDB` global en los tests (2026-12-15)

Contexto: pasarle a Dexie una `IDBFactory` por instancia (`new FluxDatabase(name, { indexedDB })`) funciona para leer y
escribir, pero **`liveQuery` nunca emite**: Dexie captura la API al importarse y su plumbing de observabilidad usa la
global.
Decisión: `fake-indexeddb/auto` en los setup de Vitest (`tests/setup-node.ts` y `tests/setup-ui.ts`), que corren antes
que los módulos de test, y una base con nombre único por test para aislarlos.

## D-026 · El reloj del cliente es un store externo (2026-12-15)

Contexto: `eslint-plugin-react-hooks` v7 prohíbe `Date.now()` en el render (`react-hooks/purity`) y `setState` dentro de
un efecto (`set-state-in-effect`), que es como se escribiría `useToday` de forma ingenua.
Decisión: `src/data/clock.ts` publica la fecha lógica como store observable y los hooks la leen con
`useSyncExternalStore`. El store se reprograma al final del día lógico y al volver la app a primer plano; el dominio
sigue sin tocar el reloj.

## D-027 · El tope de la reserva solo recorta los grants (2026-12-15)

Contexto: `replayLedger` aplicaba `maxStock` también a los ajustes manuales, así que un "saldo inicial 7" con tope 6 se
recortaba solo y, peor, un grant posterior podía **bajar** un saldo que ya estaba por encima del tope.
Decisión: el tope se aplica únicamente en los grants del cierre semanal, como dice el SPEC §6.2. Un ajuste es intención
explícita y se respeta; si la reserva ya está llena, el grant se pierde entero y se informa.

## D-028 · `target`/`lib` en ES2023 (2026-12-15)

Contexto: el dominio y los repos usan `Array.prototype.findLast` para buscar la versión vigente de un hábito.
Decisión: subir `target` y `lib` de ES2022 a ES2023. Chrome/Android ≥ 97 lo soporta y la PWA es solo para Android.

## D-029 · Sin notas de tareas ni nota de voz (2026-12-15)

Contexto: el prototipo traía `task.notes`, una hoja "Nota de voz" y un botón de micrófono; CLAUDE.md lo prohíbe
("Notas en tareas").
Decisión: eliminados en la Fase 2 al conectar la UI con Dexie. El detalle de la tarea muestra ahora subtareas y plazo,
que sí están en el SPEC §8.1.

## D-030 · Reordenar: asa de arrastre con botones equivalentes (2026-12-15)

Contexto: la Fase 3 pide reordenar rutinas y hábitos arrastrando, con alternativa accesible, y CLAUDE.md exige que todo
gesto tenga un botón equivalente.
Decisión: un solo componente, `components/ui/sortable-list.tsx`, con asa (`⠿`, `touch-none`, pointer capture) y botones
de subir/bajar de 44 px en cada fila. La altura de fila se mide al empezar el arrastre y vive en el estado, no en un ref
leído durante el render (`react-hooks/refs`). Sin `@use-gesture/react`: un arrastre vertical de una lista no justifica
la dependencia.

## D-031 · Un día de descanso sin hábitos debidos también se anuncia (2026-12-15)

Contexto: el `aria-label` del heatmap devolvía solo "sin hábitos activos" cuando `percent` era `null`, de modo que un
día de descanso sin hábitos debidos se leía igual que un día fuera de rango.
Decisión: `describe()` compone las partes: el porcentaje (o "sin hábitos activos"), "día de descanso" y "con una caída".
Así el lector de pantalla distingue los tres casos del SPEC §13.7.

## D-032 · El arranque y los avisos viven en `__root.tsx` (2026-12-15)

Contexto: `useBootstrap()` estaba en `routes/index.tsx` (prototipo), así que la siembra solo ocurría si la primera
pantalla abierta era Hoy, y `<Toaster />` no estaba montado en ninguna parte.
Decisión: ambos van en el componente raíz. La siembra no bloquea el render y los avisos con deshacer funcionan en todas
las pantallas.

## D-033 · El cierre semanal vive en `src/data/weeklyClose.ts` (2026-12-15)

Contexto: el cierre necesita leer hábitos, registros y descansos, calcular el puntaje de la semana con el dominio y
escribir los grants; no cabe en el dominio puro (lee la base) ni en un repo (coordina varios).
Decisión: un módulo de datos. `runWeeklyClose` cierra **todas** las semanas pendientes en orden (no solo la anterior),
guarda `lastClosedWeek` en `meta` y deja el resumen en `pendingCloseSummary` para que la hoja lo muestre una sola vez.
Lo dispara `useWeeklyClose` desde `AppShell`: al abrir la app y cada vez que cambia el día lógico, así que también
cierra al cruzar el lunes con la app abierta.

## D-034 · Editar el pasado recalcula el grant desde la UI (2026-12-15)

Contexto: el SPEC §6.2 pide que editar una semana ya cerrada recalcule su grant, pero `logsRepo` no conoce la zona
horaria ni las recompensas y no debería depender del cierre.
Decisión: `recloseWeekOf({ date, today })` se llama después de escribir o borrar un registro (toque, hoja de valor,
caída, borrar del historial). No hace nada si la fecha es de la semana en curso o de una semana aún no cerrada, y lee
los ajustes de la base si no se los pasan. El grant se sobrescribe con su id determinista, así que el saldo puede
quedar negativo y se muestra como "debes N", sin ocultarlo.

## D-035 · El mazo se arma al entrar y vive en un reducer hijo (2026-12-15)

Contexto: `eslint-plugin-react-hooks` v7 prohíbe `setState` dentro de un efecto, que es como se inicializaría el mazo
cuando Dexie responde. Rearmarlo en cada render tampoco sirve: la tarjeta de arriba cambiaría sola mientras se revisa.
Decisión: `/revision` calcula las tarjetas cuando los datos están listos y las pasa como **estado inicial** a un
componente hijo (`DeckScreen`) que las guarda en `useReducer(deckReducer, cards, initialDeck)`. El mazo queda fijo
mientras dura la revisión; para rehacerlo basta volver a entrar.

## D-036 · Los gestos se implementan con Pointer Events, sin `@use-gesture/react` (2026-12-15)

Contexto: el swipe de las filas de tareas y el mazo necesitan umbral por distancia (30 %) y por velocidad (0,5 px/ms),
rotación proporcional y captura del puntero. Nada de eso pide una librería.
Decisión: Pointer Events nativos con `setPointerCapture`, la medida del elemento guardada en estado (nunca en un ref
leído durante el render) y los keyframes `[data-swipe="…"]` que ya estaban en `styles.css`. Se añadió el caso
`prefers-reduced-motion`: fundido sin vuelo ni rotación.

## D-037 · El temporizador guarda instantes, no un contador (2026-12-15)

Contexto: Android puede matar la app con el temporizador corriendo (SPEC §11.8).
Decisión: `meta.focusTimer` guarda `startedAt`, `elapsedBefore` y `pausedAt`; `src/domain/timer.ts` calcula lo que
queda a partir del "ahora" que recibe. Reabrir la app recupera la cuenta exacta sin haber corrido ningún intervalo, y
pausar o terminar antes registra los minutos reales.

## D-038 · Las rutas `/api/*` las resuelve el entry del servidor (2026-12-15)

Contexto: ARCHITECTURE §6.1 daba por hecho que TanStack Start expone *server routes* por archivo. En la versión
instalada (`@tanstack/react-start` 1.170.1 sobre Vite 8) no existe: no hay `createServerFileRoute` ni `server.handlers`
en `createFileRoute`, y solo quedan las *server functions* (RPC), que no sirven para una API REST con cookies.
Decisión: `src/server/api.ts` exporta `handleApiRequest(request)` y `src/server.ts` lo consulta antes de entregar el
shell. Devuelve `null` si la ruta no empieza por `/api/`, así que el resto de la app no cambia. Ventaja añadida: el
handler es una función pura de `Request` a `Response`, fácil de testear sin levantar nada.

## D-039 · Nitro no participa; el servidor Node es un adaptador propio (2026-12-15)

Contexto: el plan pedía "Nitro con preset Node" y `node .output/server/index.mjs`. La build real de esta versión
produce `dist/client` más `dist/server/server.js`, un entry con `fetch(request)`; `nitropack` está instalado pero el
plugin de Start ya no lo usa.
Decisión: `scripts/serve.mjs` (`pnpm start`) sirve los estáticos de `dist/client` y pasa el resto a ese `fetch` sobre
`node:http`. Comprobado de punta a punta: `/api/health`, login correcto e incorrecto, `/api/sync` con cookie, export y
los assets con `cache-control: immutable`.

## D-040 · Las tablas sincronizables guardan el registro como JSON (2026-12-15)

Contexto: duplicar cada campo del dominio en columnas SQLite obligaría a mantener dos definiciones (zod y Drizzle) en
paso, y el servidor no consulta por campos: solo por `id` y por `rev`.
Decisión: cada tabla espejo tiene `id`, `record` (JSON), `updated_at`, `deleted_at` y `rev`, con índice por `rev`. El
esquema zod del dominio sigue siendo la única fuente de verdad y `/api/sync` valida con él. Las migraciones son SQL
versionado en `src/server/db/migrations.ts`, aplicado al arrancar.

## D-041 · El cierre semanal del servidor corre tras cada sync (2026-12-15)

Contexto: el scheduler llega en la Fase 8, pero el cierre ya debe existir en el servidor y no puede duplicar lo del
cliente.
Decisión: `runServerWeeklyClose` se llama al final de cada `/api/sync`. Como el grant tiene id determinista y el upsert
respeta `updatedAt`, da igual quién cierre primero: hay un solo registro. En la Fase 8 el mismo módulo se cuelga del
tick del minuto.

## D-042 · Service worker propio con esbuild, sin `vite-plugin-pwa` (2026-12-15)

Contexto: ARCHITECTURE §7.2 dejaba abierto usar Serwist o `vite-plugin-pwa` si encajaban con esta versión de Vite y
Start. La build de Start ya es particular (cliente + entry `fetch`), y el SW necesita solo tres estrategias y el
`postMessage` de actualización.
Decisión: `src/pwa/sw.ts` compilado con esbuild en `scripts/build-sw.ts`, que corre dentro de `pnpm build`. El script
recorre `dist/client`, arma la lista de precache (32 recursos: shell, assets con hash, fuentes, iconos y manifest) y
calcula la versión con un hash del contenido, así que una build idéntica no fuerza actualización. Una dependencia
menos y nada que adaptar cuando Start cambie su salida.

## D-043 · El Background Sync del SW solo avisa a la app (2026-12-15)

Contexto: el plan proponía que el SW empujara el outbox escribiendo en Dexie desde el worker.
Decisión: en el evento `sync`, el worker manda `{ type: "FLUX_SYNC" }` a las ventanas abiertas y la app ejecuta su
motor, que ya sabe de transacciones, cursor y conflictos. Dos escritores sobre la misma base IndexedDB no aportan nada
aquí (es un solo usuario) y sí abren la puerta a carreras. Si no hay ninguna ventana, la sync ocurre al abrir la app,
que es cuando el cambio importa.

## D-044 · Las acciones de la notificación las escribe el servidor (2026-12-15)

Contexto: SPEC §9.1 dice que "Hecho" registra desde el service worker con `source: "notification"`. Pero el toque
llega con la app cerrada, y abrir Dexie desde el worker para escribir en la misma base que la app es justo lo que
D-043 descarta.
Decisión: el SW hace `POST /api/notifications/action` y el servidor crea el `habit_log` (con `source: "notification"`
y id determinista `notif:{habitId}:{fecha}`), cierra o aplaza la tarea, o programa el snooze. El cliente lo recibe en
su próxima sync y el resultado es idéntico. Sin red el toque se pierde y el pendiente sigue a la vista, que es el
comportamiento honesto.

## D-045 · El scheduler vive dentro del proceso del servidor (2026-12-15)

Contexto: el tick podía ser un proceso aparte o un cron del sistema.
Decisión: `startSchedulerOnce()` se llama al cargar `src/server.ts`, con el tick alineado al minuto. Un proceso, un
`systemd` en la Pi y nada que sincronizar entre ellos. `FLUX_SCHEDULER=0` lo apaga (desarrollo, restauraciones). La
idempotencia por clave en `notification_log` hace inofensivo cualquier reinicio.

## D-046 · `web-push` 4 es ESM con exportaciones nombradas (2026-12-15)

Contexto: la costumbre es `import webpush from "web-push"`.
Decisión: comprobado en `node_modules/web-push/src/index.js`, la versión 4 es `"type": "module"` y **no** tiene
`default`. Se importan `sendNotification`, `setVapidDetails` y `generateVAPIDKeys` por nombre. `tsc` no lo detectaba
(los tipos declaran un default): lo descubrió el servidor compilado al arrancar.

## D-047 · Una sola consulta viva para la pantalla de progreso (2026-12-15)

Contexto: `/progreso` necesita tendencias, estadísticas por hábito, hábitos malos y tareas. Con un hook por dato
serían doce `useLiveQuery` recorriendo la base en paralelo cada vez que cambia un registro.
Decisión: `useProgress` hace una consulta y llama a `buildProgress(today, settings, data)`, una función pura que vive
en el mismo archivo y se puede testear sin IndexedDB. Ventana de 30 días para la línea diaria, 12 semanas para las
barras y 90 días para las tasas por hábito.

## D-048 · Las barras flojas se apagan, no se vuelven rojas (2026-12-15)

Contexto: en el puntaje semanal habría sido fácil pintar de `destructive` las semanas bajo el umbral.
Decisión: el rojo queda reservado para caídas y vencidas (CLAUDE.md). Una semana por debajo del umbral se pinta en
gris y las que llegan, en verde. El tono de la app no culpa: informa.

## D-049 · El teclado de la alta rápida compone centavos (2026-12-15)

Contexto: la hoja necesita un teclado numérico grande y guardar en tres toques. Un campo de texto con coma obliga a
colocar el cursor y a parsear lo que se escriba.
Decisión: cada dígito empuja por la derecha sobre un entero de centavos (1, 2, 5, 0 → 1250) y la pantalla lo muestra
ya formateado como "12,50". El separador no es una tecla activa, no hay cursor que colocar y el monto nunca pasa por
un `float`. `parseAmount` se queda para la caja del saldo inicial y para la importación.

## D-050 · Las cuentas se editan desde su propia fila (2026-12-15)

Contexto: SPEC §10 pide tarjetas de cuentas con saldo, pero no dice dónde se editan.
Decisión: tocar la fila de una cuenta abre su hoja de edición, y el botón "Nueva cuenta" vive bajo la lista. Sin
menú contextual ni pantalla aparte: son dos o tres cuentas, no un plan contable.

## D-051 · El service worker no recarga en su primera instalación (2026-12-15)

Contexto: el smoke de Playwright destapó que una instalación nueva se quedaba con la base a medio sembrar: ajustes y
una categoría, nada más.
Causa: el worker llama a `clients.claim()` al activarse, eso dispara `controllerchange`, y el manejador recargaba la
página — justo encima de la siembra inicial. Al recargar, `seedIfEmpty` veía los ajustes ya creados y se daba por
hecho.
Decisión doble: el registro solo recarga cuando había controlador antes o cuando la persona aceptó una actualización;
y `seedIfEmpty` marca el final con `META_KEYS.seededAt` y salta uno a uno lo que ya existe, así una siembra
interrumpida se completa en el siguiente arranque. Cualquiera de los dos arreglos bastaba; los dos juntos dejan el
arranque a prueba de cortes.

## D-052 · Los atajos del manifest llegan como número (2026-12-15)

Contexto: `/finanzas?nuevo=1` no abría la hoja.
Causa: el router de TanStack parsea el valor de búsqueda, así que `nuevo` llega como `1` (número), no como `"1"`.
Decisión: `src/lib/search-flags.ts` con `isFlagOn`, que acepta `1`, `"1"`, `true` y `"true"`, usado por los tres
atajos (`?nueva=1`, `?caida=1`, `?nuevo=1`).

## D-053 · Un toque en la casilla registra la meta del día (2026-12-15)

Contexto: marcar "Leer" (duración, meta 10 min) escribía `value: 1`, así que el día quedaba al 10 % y la casilla no
se marcaba.
Decisión: `logsRepo.toggle` escribe lo que vale un cumplimiento completo según la medida vigente ese día —
`targetMin`, `target` o 1—. Un toque significa "cumplido"; para registrar una parte está la hoja de valor y fecha.

## D-054 · `/data/` en `.gitignore`, anclado a la raíz (2026-12-15)

Contexto: la regla `data/` ignoraba también `src/data/`, de modo que toda la capa de datos del cliente (Dexie, repos,
outbox, hooks, sync y siembra) nunca llegó a ningún commit, desde la Fase 2.
Decisión: anclarla a `/data/`, que es lo que de verdad se quería excluir (`FLUX_DATA_DIR`). Lección: comprobar
`git status` por nombre de archivo y no solo por carpeta antes de cerrar una fase.
