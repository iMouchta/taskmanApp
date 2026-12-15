# CLAUDE.md — Flux

App **personal** (un solo usuario) de hábitos buenos y malos con puntaje diario, recompensas semanales acumulables,
tareas con plazo y finanzas simples. **PWA para Android**, **offline-first**, con servidor propio (Node + SQLite) que
más adelante vivirá en una Raspberry Pi 3B+ accesible solo por Tailscale.

Partimos de un prototipo generado en Lovable (TanStack Start + React 19 + Tailwind v4) con datos simulados.
El proyecto ya **no** se edita en Lovable.

## Documentos (leer antes de programar)

- `docs/SPEC.md` — producto y reglas de negocio. **Fuente de verdad.**
- `docs/ARCHITECTURE.md` — stack, estructura, modelo de datos, sync, servidor, PWA.
- `docs/PLAN.md` — fases con criterios de aceptación y **Bitácora** (estado actual del trabajo).
- `docs/DECISIONS.md` — decisiones tomadas; agrega las tuyas aquí.

## Comandos

Usa el gestor de paquetes que indique el lockfile del repo (no mezcles).

- `dev` · `build` · `preview` · `lint` · `format` (existentes)
- `typecheck` · `test` · `test:watch` (se agregan en la Fase 0)
- `db:generate` · `db:migrate` · `flux:hash-password` · `flux:backup` · `flux:vapid` (fases 6–8)

Antes de dar algo por terminado: `typecheck`, `lint`, `test` y `build` en verde.

## Reglas de arquitectura

1. **Dominio puro** en `src/domain/`: sin React, sin Dexie, sin código de servidor, sin leer el reloj
   (el "ahora" entra como parámetro). Todo cálculo de puntaje, rachas, recompensas, recordatorios y resúmenes vive ahí,
   con tests. Cliente y servidor usan el mismo código.
2. **Fechas**: usar siempre `src/domain/time.ts`. Las fechas lógicas son `YYYY-MM-DD` con hora de corte (04:00 por
   defecto). **Prohibido** `toISOString().slice(0, 10)` o `new Date("YYYY-MM-DD")` para fechas locales.
3. **Persistencia cliente** solo a través de repos en `src/data/repos/` (escritura + outbox en la misma transacción).
   Los componentes leen con hooks (`useLiveQuery`) y nunca tocan Dexie directamente.
4. **Código de servidor** solo en `src/server/` y en rutas `/api/*`. Jamás importarlo desde componentes.
5. **Soft delete** (`deletedAt`) en todo lo sincronizable. Dinero en **enteros** (unidades menores).
6. Rutas **client-only** (`defaultSsr: false`). La UI nunca espera a la red.
7. Antes de usar APIs de TanStack Start/Router, Nitro (v3 beta), Dexie o Drizzle, **verifica en la versión instalada**
   (código en `node_modules` y su documentación). No asumas APIs de memoria.

## UI y diseño

- Interfaz 100 % en **español**; identificadores, código y commits en inglés.
- Respetar el design system de `src/styles.css` (noir, bordes finos, tipografías mono). **No agregar colores**:
  verde (`accent`, `heat-*`) solo para cumplido/positivo; `destructive` solo para caídas y vencidas.
- Mobile-first 360–430 px, objetivos táctiles ≥ 44 px, safe areas, `dvh`, `prefers-reduced-motion`.
- Reutilizar componentes existentes (`components/ui`, heatmap, tarjetas del prototipo) antes de crear nuevos.
- Cada gesto tiene un botón equivalente. Cada acción destructiva o swipe tiene **deshacer**.
- Tono de los textos: breve, neutro, alentador. Sin culpa.

## Dependencias

Permitidas además de las existentes: `dexie`, `dexie-react-hooks`, `@date-fns/tz`, `@use-gesture/react`,
`better-sqlite3`, `drizzle-orm`, `drizzle-kit`, `web-push`, `@fontsource/*`, `vitest`, `@testing-library/react`,
`jsdom`, `fake-indexeddb`, `esbuild`, `sharp` (dev), `@playwright/test` (Fase 11).
Cualquier otra: solo si es claramente necesaria, anotándola en `DECISIONS.md`.

## No hacer

- Gestión de usuarios, registro, roles, multi-tenant.
- Analítica, servicios cloud de terceros, bases de datos externas.
- Notas en tareas, tareas repetitivas (lo repetitivo es un hábito), tienda o precios en recompensas.
- Secretos en el repo (`.env` va en `.gitignore`; mantener `.env.example`).
- Pedir permisos del navegador al abrir la app (solo desde un botón).
- Romper el funcionamiento offline.
- Ejecutar la Fase 12 (despliegue en la Pi) sin que se pida explícitamente.

## Forma de trabajar

- Sigue `docs/PLAN.md` fase por fase. Al terminar una fase: casillas marcadas, entrada en la Bitácora, commit
  `feat(fase-N): …`.
- Si el contexto se compacta o empieza una sesión nueva: lee este archivo, `PLAN.md` (Bitácora) y continúa donde quedó.
- Ante una ambigüedad: elige la opción más simple coherente con el SPEC, anótala en `DECISIONS.md` y sigue.
  Pregunta solo ante decisiones irreversibles.
- Puedes usar subagentes para explorar el repo o revisar una fase terminada, pero las decisiones y la integración son tuyas.
