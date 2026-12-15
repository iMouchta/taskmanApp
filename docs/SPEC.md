# Flux — Especificación de producto

> Fuente de verdad del **qué** y del **por qué**. Si el código contradice este documento, gana este documento
> (o se actualiza aquí primero y se anota en `docs/DECISIONS.md`).
> El **cómo** técnico está en `docs/ARCHITECTURE.md`; el orden de trabajo en `docs/PLAN.md`.

---

## 0. Visión

Flux es una app **personal y privada** (una sola persona la usa) para:

1. **Medir y mejorar hábitos**, tanto buenos (construir) como malos (dejar/controlar).
2. **Recompensarme cada semana** si hice un buen trabajo, con recompensas que se **acumulan** si no las uso.
3. **Organizar tareas** que surgen en el día (soy dev con un trabajo exigente: necesito capturar rápido y priorizar).
4. **Llevar cuentas simples** (2–3 cuentas, ingresos y egresos).

Se usa casi exclusivamente desde un **celular Android** como **PWA instalada**, debe funcionar **sin conexión**
y sincronizar con un servidor propio (más adelante en una Raspberry Pi accesible solo por Tailscale).

### Principios de producto

- **Registrar algo cuesta menos de 3 segundos.** Un toque o un swipe. Formularios solo para crear/editar.
- **Honesto, no punitivo.** Los números dicen la verdad (las caídas restan), pero el tono de los textos es neutro y
  alentador. Nada de culpa, nada de emojis de calavera.
- **Offline primero.** Nunca un spinner bloqueante por red. La red es un detalle de sincronización.
- **Quieto y sobrio.** Respeta el design system noir existente (`src/styles.css`): fondo casi negro, bordes finos,
  tipografía monoespaciada, **un solo acento verde** para "cumplido". El rojo (`destructive`) solo para caídas y vencidas.
- **Sin gestión de usuarios.** Un único usuario con contraseña. No construir registro, roles, invitaciones ni multi-tenant.

---

## 1. Glosario

| Término                    | Significado                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Día lógico**             | El "día" de la app. Empieza a la **hora de corte** (por defecto 04:00), no a medianoche. Si me acuesto a las 2 a. m., lo que registre cuenta para el día anterior. |
| **Hábito bueno** (`build`) | Algo que quiero hacer: leer, ejercitarme, pasear a mis perros.                                                                                                     |
| **Hábito malo** (`quit`)   | Algo que quiero dejar o controlar: fumar. Se asume **limpio** cada día salvo que registre una **caída**.                                                           |
| **Registro** (`habit_log`) | Una marca de cumplimiento de un hábito bueno en un día lógico (con valor si es por duración/cantidad).                                                             |
| **Caída**                  | Registro de un hábito malo (p. ej. "fumé 2 cigarrillos"). Puede estar **cubierta** por la reserva de recompensas o **no cubierta**.                                |
| **Rutina**                 | Secuencia ordenada de hábitos en un **bloque** del día (Mañana / Tarde / Noche). Un hábito es algo planificado dentro de una rutina.                               |
| **Día de descanso**        | Día marcado manualmente en que los hábitos buenos no cuentan como pendientes ni rompen rachas. Tiene cupo mensual.                                                 |
| **Puntaje diario**         | Porcentaje 0–100 % que resume qué tan bien fue el día. Alimenta el heatmap (mide mi "nivel de satisfacción" del día).                                              |
| **Puntaje semanal**        | Porcentaje de la semana (lunes–domingo). Decide las recompensas.                                                                                                   |
| **Recompensa**             | "Obsequio" semanal que me gano si la semana supera un umbral (p. ej. 1–2 cigarrillos). **No es una tienda**: no hay compras ni precios.                            |
| **Reserva**                | Unidades de recompensa ganadas y no usadas. Se acumulan semana a semana (con tope).                                                                                |
| **Tarea**                  | Algo que surge, tiene plazo y **no se repite**. No suma ni resta puntos. Si se repite, es un hábito.                                                               |
| **Cuenta / Movimiento**    | Módulo de finanzas: 2–3 cuentas, ingresos, egresos y transferencias.                                                                                               |

---

## 2. Tiempo: reglas que todo el código debe respetar

Los errores de fechas son el bug más probable de esta app. Estas reglas son obligatorias.

### 2.1 Zona horaria

- Se toma del dispositivo (`Intl.DateTimeFormat().resolvedOptions().timeZone`) en el primer uso y se guarda en
  `settings.timezone`. Si el dispositivo reporta otra zona más tarde, mostrar un aviso en Ajustes con botón
  "Usar <zona> desde ahora"; no cambiarla en silencio.
- El servidor **siempre** usa `settings.timezone` para calcular días lógicos, recordatorios y cierres.

### 2.2 Día lógico

- `settings.dayStartHour` (entero 0–6, por defecto **4**).
- `logicalDate(instant, tz, dayStartHour)` = fecha local (en `tz`) de `instant − dayStartHour horas`, formato `YYYY-MM-DD`.
- Ejemplos con `dayStartHour = 4`:
  - sábado 02:10 → **viernes**
  - sábado 03:59 → **viernes**
  - sábado 04:00 → **sábado**
- Cambiar `dayStartHour` solo afecta registros **futuros**: cada registro guarda su `date` lógica explícita al crearse.

### 2.3 Representación

- **Fecha lógica**: string `YYYY-MM-DD` (tipo `LogicalDate`, branded en TS). Se compara como string.
- **Instante**: número epoch ms (UTC). Campos `occurredAt`, `createdAt`, `updatedAt`, `deletedAt`.
- **Hora del día**: string `HH:MM` en hora local de `settings.timezone`.
- Prohibido derivar una fecha local con `toISOString().slice(0, 10)` o con `new Date("YYYY-MM-DD")` sin zona.
  El prototipo lo hace en `mock-data.ts` (`iso()`, `buildHabitHistory`) y está mal: a las 21:00 en una zona UTC−4
  devuelve el día siguiente.
- Para **mostrar** una `LogicalDate` hay que formatearla como fecha de calendario, sin pasar por la zona del
  dispositivo: el heatmap actual hace `new Date(date + "T00:00:00Z").toLocaleDateString("es-ES", …)` **sin**
  `timeZone: "UTC"` y en zonas negativas muestra el día anterior. Bug a corregir.

### 2.4 Semana y mes

- Semana = **lunes a domingo** en días lógicos. Identificador ISO `YYYY-Www` (p. ej. `2026-W49`), usando
  ISO week-year (`date-fns`: `getISOWeek`, `getISOWeekYear` sobre la fecha lógica).
- Lunes 03:00 con corte 04:00 sigue siendo **domingo** → pertenece a la semana anterior.
- Mes = mes calendario de la fecha lógica (`YYYY-MM`).

---

## 3. Hábitos

### 3.1 Modelo

```ts
type Polarity = "build" | "quit";
type Measure =
  | { kind: "check" } // sí / no
  | { kind: "duration"; targetMin: number } // p. ej. leer 10 min
  | { kind: "count"; target: number; unit: string }; // p. ej. 8 vasos
type Schedule =
  | { type: "daily" }
  | { type: "weekdays"; days: (1 | 2 | 3 | 4 | 5 | 6 | 7)[] } // 1 = lunes … 7 = domingo
  | { type: "perWeek"; times: 1 | 2 | 3 | 4 | 5 | 6 | 7 }; // N veces por semana, cualquier día
type Difficulty = 1 | 2 | 3; // fácil / media / difícil → peso 10 / 20 / 30 pts

type HabitVersion = {
  // parámetros que afectan el puntaje, versionados en el tiempo
  effectiveFrom: LogicalDate;
  schedule: Schedule; // ignorado en hábitos "quit" (siempre aplican todos los días)
  measure: Measure; // en "quit" siempre { kind: "count", target: 0, unit } (unit p. ej. "cigarrillos")
  difficulty: Difficulty;
};

type Habit = {
  id: string;
  name: string;
  emoji: string; // un glifo; el prototipo usa ✿ ❍ ✦ ☾ — mantener ese estilo, no emojis de color
  polarity: Polarity;
  categoryId: string | null;
  routineId: string | null; // solo build; null = "sin rutina"
  order: number; // orden dentro de la rutina
  tone: "pink" | "cyan" | "lime" | "violet" | "amber";
  versions: HabitVersion[]; // ordenadas por effectiveFrom asc; la primera = startDate del hábito
  reminders: Reminder[]; // ver §9
  archivedAt: number | null; // archivado: deja de contar desde su fecha lógica, conserva historial
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

type HabitLog = {
  id: string;
  habitId: string;
  date: LogicalDate;
  value: number; // check: 1 · duration: minutos · count: cantidad · quit: unidades de la caída
  coveredUnits: number; // solo quit: cuántas unidades cubrió la reserva (0..value)
  occurredAt: number;
  source: "app" | "notification" | "deck" | "timer";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
```

### 3.2 Semántica

- **Inicio**: un hábito existe desde `versions[0].effectiveFrom`. Días anteriores **no cuentan** (ni a favor ni en contra).
  Arregla el bug del heatmap actual, que divide por la cantidad de hábitos de hoy en todo el historial.
- **Archivado**: deja de contar desde el día lógico en que se archiva. **Eliminado** (`deletedAt`): desaparece también
  del historial y de los puntajes (pedir confirmación: "Se borrará su historial").
- **Editar un hábito**: los cambios de `schedule`, `measure` o `difficulty` crean una nueva versión con
  `effectiveFrom = hoy` por defecto. La hoja de edición ofrece "Aplicar también al pasado", que reemplaza todas las
  versiones por una sola. Nombre, emoji, rutina, tono y recordatorios no se versionan.
- **Varios registros el mismo día** se suman (`duration` y `count`). En `check` y en `perWeek` un día cuenta como
  máximo una vez.
- **Crédito de un hábito bueno en un día** `credit(h, d) ∈ [0, 1]`:
  - `check`: 1 si hay algún registro.
  - `duration`: `min(1, Σminutos / targetMin)`.
  - `count`: `min(1, Σcantidad / target)`.
- **Cumplido** = `credit === 1`.
- **Debido en el día** (`isDue`): `daily` → siempre; `weekdays` → si el día de la semana está en la lista;
  `perWeek` → nunca es "debido" un día concreto (ver puntaje). Ningún hábito bueno es debido en un **día de descanso**.
- **Hábitos malos**: no se marcan cada día. El día es **limpio** si no hay caídas. Una caída se registra con cantidad
  (stepper, por defecto 1) y opcionalmente se cubre con la reserva (§6).
- No se permiten registros en fechas lógicas **futuras**. El pasado se edita libremente (por ahora; dejar la regla
  centralizada en una función `canEditDate(date, today)` para poder restringirla después).

### 3.3 Hábitos iniciales (se ofrecen en el onboarding, todos editables)

| Hábito              | Tipo  | Medida                 | Frecuencia         | Dificultad | Rutina / bloque | Notas                                   |
| ------------------- | ----- | ---------------------- | ------------------ | ---------- | --------------- | --------------------------------------- |
| Leer                | build | duración 10 min        | 1 vez por semana   | 1          | Noche           |                                         |
| Ejercitarme         | build | sí/no                  | 3 veces por semana | 3          | Tarde           | Recordatorio con "solo si voy atrasado" |
| Pasear a mis perros | build | sí/no                  | diaria             | 1          | Tarde           | Frecuencia ajustable en el onboarding   |
| Fumar               | quit  | unidades "cigarrillos" | todos los días     | 3          | —               | Vinculado a la recompensa "Cigarrillo"  |

El onboarding permite agregar más hábitos libres. No inventar otros hábitos semilla.

---

## 4. Rutinas y días de descanso

### 4.1 Rutinas

```ts
type Block = "morning" | "afternoon" | "night"; // UI: Mañana / Tarde / Noche
type Routine = {
  id: string;
  name: string;
  emoji: string;
  tone: Habit["tone"];
  block: Block;
  startTime: string | null; // "HH:MM" opcional
  order: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
```

- Los **pasos** de una rutina son sus hábitos `build` (por `routineId`, ordenados por `order`). El prototipo modela pasos
  sueltos con `done`: migrar ese concepto a hábitos reales (cada paso = un hábito diario, dificultad 1 por defecto).
- La vista de rutina muestra, para hoy: hábitos debidos (pendientes / hechos) y hábitos `perWeek` cuya meta semanal
  aún no se cumplió (etiqueta "2/3 esta semana"). Los `perWeek` ya cumplidos se colapsan en "Meta semanal cumplida".
- Progreso de la rutina = hechos / (debidos + perWeek mostrados).
- "Bloque actual": mañana hasta 12:00, tarde hasta 19:00, noche el resto (configurable en Ajustes).
- Hábitos sin rutina se agrupan como "Sin rutina".

### 4.2 Días de descanso

- Se marcan manualmente por día lógico (`rest_days`: `{ id, date, createdAt, … }`). Se puede marcar en el pasado.
- Cupo: `settings.restDaysPerMonth` (por defecto **4**). Al superarlo, no bloquear: avisar "Superaste tu cupo de
  descanso de este mes (5/4)" y dejar decidir.
- Efectos en un día de descanso:
  - Los hábitos `build` no son debidos y no rompen rachas.
  - Si igual hago un hábito `build`, suma puntos (bonus) pero no aumenta lo esperado.
  - **Los hábitos `quit` siguen aplicando** (descansar no es permiso para fumar). Decirlo en la UI al marcar descanso.
  - Las metas `perWeek` no cambian.

---

## 5. Puntaje

Toda esta lógica vive en `src/domain/scoring.ts`, es **pura**, se comparte entre cliente y servidor y tiene tests.

Peso de un hábito: `w = 10 × difficulty` (10, 20 o 30), según la versión vigente ese día.

### 5.1 Puntaje diario de un día lógico `d`

Se consideran los hábitos **activos** en `d` (existían, no archivados antes, no eliminados).

| Caso                                                                     | Esperado `E` | Obtenido `P`                                   |
| ------------------------------------------------------------------------ | ------------ | ---------------------------------------------- |
| build `daily`/`weekdays` debido en `d`                                   | `+w`         | `+w × credit`                                  |
| build en día de descanso, con registro                                   | `+0`         | `+w × credit` (bonus)                          |
| build `perWeek` **con registro** en `d` (y dentro de las N de la semana) | `+w`         | `+w × credit`                                  |
| build `perWeek` sin registro en `d`                                      | `0`          | `0` (no penaliza el día; la semana sí lo mide) |
| quit, día sin caídas                                                     | `+w`         | `+w`                                           |
| quit, solo caídas cubiertas                                              | `+w`         | `+w` (uso planificado, no es fallo)            |
| quit, con unidades **no cubiertas** `u > 0`                              | `+w`         | `−w × u`                                       |

- `percent(d) = E > 0 ? clamp(P / E, 0, 1) × 100 : null` (null = sin hábitos activos → celda vacía).
- También se guarda `points = P` (puede ser negativo) para estadísticas.
- `hasUncoveredFall(d)` = hay alguna caída no cubierta ese día.

**Nivel del heatmap** (5 niveles, tokens `--heat-0..4`):

| Condición                         | Nivel                   |
| --------------------------------- | ----------------------- |
| `percent === null` o fecha futura | celda vacía (sin color) |
| `percent === 0`                   | 0                       |
| `< 40`                            | 1                       |
| `< 70`                            | 2                       |
| `< 90`                            | 3                       |
| `≥ 90`                            | 4                       |

Además: **día de descanso** → borde punteado / patrón sutil sobre su nivel; **caída no cubierta** → punto `destructive`
de 3 px en la esquina. No introducir nuevos colores.

### 5.2 Puntaje semanal de la semana `W`

| Caso                     | Esperado                                                        | Obtenido                                                                                                |
| ------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| build `daily`/`weekdays` | `Σ w` de los días debidos (sin descansos)                       | `Σ w × credit`                                                                                          |
| build `perWeek` N        | `w × N`                                                         | `w × min(N, días con registro cumplido)`; los días con crédito parcial suman su fracción, sin superar N |
| quit                     | `w × días activos de la semana` (los descansos también cuentan) | suma de lo obtenido cada día según §5.1                                                                 |

`weekPercent = clamp(P / E, 0, 1) × 100`. Si un hábito empezó a mitad de semana, solo cuentan sus días activos
(para `perWeek`: `N × díasActivos / 7`, redondeado hacia arriba).

La semana en curso se muestra en vivo como **proyección** ("vas 64 %, te faltan 2 ejercicios para el 90 %").

### 5.3 Ejemplos que deben ser tests

Hábitos: Pasear (daily, check, w = 10), Ejercitarme (perWeek 3, check, w = 30), Leer (perWeek 1, duración 10 min, w = 10),
Fumar (quit, w = 30).

- **Día A**: paseo ✓, sin ejercicio, sin lectura, sin caídas.
  `E = 10 + 30 = 40`, `P = 10 + 30 = 40` → **100 %**, nivel 4.
- **Día B**: paseo ✓, ejercicio ✓, 1 cigarrillo no cubierto.
  `E = 10 + 30 + 30 = 70`, `P = 10 + 30 − 30 = 10` → **14,3 %**, nivel 1, con punto rojo.
- **Día C**: paseo ✗, leí 5 min, 1 cigarrillo cubierto.
  `E = 10 + 10 + 30 = 50`, `P = 0 + 5 + 30 = 35` → **70 %**, nivel 3.
- **Semana**: paseo debido 6 días (1 descanso) y hecho 5; ejercicio 2 de 3; lectura 1 de 1 completa; fumar: 5 días
  limpios, 1 día con 1 cubierto, 1 día con 2 no cubiertos.
  - Paseo: `E = 60`, `P = 50` · Ejercicio: `E = 90`, `P = 60` · Lectura: `E = 10`, `P = 10`
  - Fumar: `E = 7 × 30 = 210`, `P = 5×30 + 30 + (−2×30) = 120`
  - Total: `P = 240`, `E = 370` → **64,9 %**.

---

## 6. Recompensas semanales

No hay tienda ni transacciones: cada semana que cumplo, me gano un obsequio. Si no lo uso, **se acumula** para otra
semana. Eso me ayuda por los dos lados: me lo gano siendo constante y, si lo guardo, acumulo más tiempo limpio.

### 6.1 Modelo

```ts
type Reward = {
  id: string;
  name: string;
  emoji: string; // p. ej. "Cigarrillo"
  unitLabel: string; // "cigarrillo" / "cigarrillos"
  linkedHabitId: string | null; // hábito quit al que cubre (Fumar)
  tiers: { minWeekPercent: number; units: number }[]; // p. ej. [{70, 1}, {90, 2}]
  maxStock: number | null; // tope de la reserva; por defecto 6
  active: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

type RewardLedgerEntry = {
  id: string; // grants: id determinista `grant:{rewardId}:{weekId}`
  rewardId: string;
  kind: "grant" | "redeem" | "adjust";
  units: number; // grant/adjust: ganadas o ajustadas (adjust puede ser negativo) · redeem: usadas (positivo)
  weekId: string | null; // solo grant
  habitLogId: string | null; // redeem vinculado a una caída
  occurredAt: number;
  note: string | null; // adjust: motivo ("saldo inicial")
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
```

### 6.2 Reglas

- **Cierre semanal**: cuando empieza un nuevo día lógico lunes, se evalúa la semana anterior. `units` = el del tier más
  alto cuyo `minWeekPercent ≤ weekPercent` (0 si ninguno). Se hace un _upsert_ del grant con id determinista
  `grant:{rewardId}:{weekId}`: así cliente y servidor pueden cerrar la semana sin crear duplicados (idempotente),
  aunque la app haya estado offline.
- **Editar el pasado** recalcula el grant de esa semana (upsert con las nuevas unidades). Si el saldo queda negativo
  porque ya usé lo que ahora no me corresponde, se muestra negativo ("debes 1") y se descuenta del próximo grant.
  Sin ocultarlo.
- **Saldo de la reserva**: se obtiene repasando el ledger en orden cronológico (grants por inicio de su semana,
  el resto por `occurredAt`) y aplicando el tope `maxStock` **en cada grant**. Las unidades que exceden el tope se
  pierden y se informan ("Reserva llena: se perdió 1 cigarrillo"). Función pura y testeada.
- **Usar con una caída**: al registrar una caída de un hábito vinculado, la hoja muestra
  "Usar de mi reserva (quedan N)". Activo por defecto si hay saldo; cubre `min(saldo, cantidad)` unidades. Se crea
  un `redeem` con `habitLogId`. Si se borra la caída, se borra el `redeem`.
- **Uso manual** (recompensas sin hábito vinculado, p. ej. "Pedir pizza"): botón "Usar 1" en la pantalla de Recompensas.
- **Saldo inicial** opcional al crear la recompensa → entrada `adjust` con nota.
- **Notificación de cierre** (lunes, §9): "Semana 49: 86 %. Ganaste 1 cigarrillo. Reserva: 3."
- Pantalla de Recompensas: saldo actual grande, progreso de la semana en curso hacia cada tier, historial del ledger,
  editar tiers y tope.

### 6.3 Métricas de hábitos malos

- **Días limpios seguidos**: días lógicos consecutivos sin ninguna caída (cubierta o no).
- **Racha de control**: días consecutivos sin caídas **no cubiertas**.
- **Días desde la última caída**, **unidades por semana** (cubiertas vs no cubiertas) vs unidades ganadas.

### 6.4 Ejemplos que deben ser tests

Tiers `[{70, 1}, {90, 2}]`, tope 6:

1. Semana a 92 % → +2 (saldo 2). Caída de 1 cubierta → saldo 1. Semana siguiente a 75 % → +1 (saldo 2).
2. Edito la primera semana y baja a 60 % → su grant pasa a 0 → saldo recalculado = −1 + 1 = 0.
3. Saldo 5, grant de 2 → saldo 6, se informa 1 perdida.
4. Cerrar la misma semana dos veces (cliente y servidor) → un solo grant.
5. Semana a 64,9 % (ejemplo §5.3) → 0 unidades.

---

## 7. Rachas

- **Hábito build `daily`/`weekdays`**: días debidos consecutivos cumplidos (`credit === 1`), saltando días no debidos
  y descansos. El día de hoy, si aún no está cumplido, **no rompe** la racha (está pendiente hasta que termine el día lógico).
- **Hábito build `perWeek`**: semanas consecutivas con la meta cumplida ("4 semanas seguidas"). La semana en curso no rompe.
- **Hábito quit**: ver §6.3.
- **Racha global** (cabecera de la app): días lógicos consecutivos con `percent ≥ settings.globalStreakThreshold`
  (por defecto **70**). Los descansos se saltan; hoy no rompe hasta que termine.
- Se calculan también la **mejor racha** de cada tipo (recorrido del historial; los volúmenes son pequeños).

---

## 8. Tareas

Una tarea surge en el día, tiene un plazo y **no entra en la dinámica de puntos** (una entrevista, limpiar la cocina…).
Si algo se repite, es un hábito: al crear una tarea, si el título coincide con un hábito o la persona intenta poner
repetición, sugerir "¿Se repite? Créalo como hábito" con acción de convertir.

### 8.1 Modelo

```ts
type TaskStatus = "pending" | "in_progress" | "completed" | "discarded";
type TaskPriority = "low" | "medium" | "high";
type Task = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  categoryId: string | null;
  scheduledDate: LogicalDate | null; // cuándo planeo hacerla (null + sin plazo = Bandeja)
  startTime: string | null; // "HH:MM" opcional, para la línea de tiempo de Hoy
  estimateMin: number | null; // tiempo estimado
  dueDate: LogicalDate | null; // plazo
  dueTime: string | null; // hora límite opcional
  subtasks: { id: string; title: string; done: boolean; order: number }[];
  remindAt: number | null; // instante opcional de aviso
  completedAt: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
```

Respecto del prototipo: se **eliminan** `notes` (sin notas), `isRoutine` (las rutinas son hábitos) y `durationMin`
(pasa a `estimateMin`); `date` pasa a `scheduledDate` y se agregan plazo, subtareas y estado `discarded`.

### 8.2 Reglas

- **Vencida**: `dueDate < hoy` (o hoy y pasó `dueTime`) y no completada/descartada → etiqueta roja "Vencida" y aparece
  arriba en Hoy.
- **Posponer**: `scheduledDate = mañana`. Si eso supera el `dueDate`, avisar ("Queda después del plazo") sin bloquear.
- Completar todas las subtareas **sugiere** completar la tarea (toast con acción), no la completa sola.
- Completar → `completedAt`. Descartar → estado `discarded` (sale de las listas, queda en "Hechas" filtrable).
- **Captura rápida** con tokens (parser puro en `src/domain/quickAdd.ts`, con tests):
  - `hoy`, `mañana`, `lun`…`dom` → `scheduledDate`
  - `plazo:vie` o `!vie` → `dueDate`
  - `!!` / `!!!` → prioridad media / alta (por defecto baja)
  - `#prof` → categoría por prefijo de nombre o id
  - `30m`, `1h`, `1h30` → `estimateMin`
  - `@15:00` → `startTime`
  - El resto del texto → `title`. Mostrar los tokens reconocidos como chips antes de guardar.
- Aviso opcional por tarea (`remindAt`): "10 min antes de la hora" o "a las 9:00 del día del plazo".

### 8.3 Vistas

- **Hoy**: vencidas + programadas para hoy + con plazo hoy. Con `startTime`: línea de tiempo; sin hora: lista por prioridad.
- **Próximas**: agenda agrupada por día (7 días) y luego "Más adelante".
- **Bandeja**: sin fecha ni plazo.
- **Hechas**: completadas y descartadas, últimas 30 días, con buscador.

---

## 9. Notificaciones y resúmenes

Android + PWA instalada → Web Push real desde el servidor. Todo configurable en Ajustes; textos cortos, en español y
sin culpa.

### 9.1 Recordatorios

```ts
type Reminder = {
  id: string;
  time: string /* HH:MM */;
  days: (1 | 2 | 3 | 4 | 5 | 6 | 7)[];
  onlyIfBehind: boolean;
};
```

- Por hábito (pensado para hábitos tipo tarea, como ejercitarme). No se envía si: el hábito ya está cumplido hoy, es día
  de descanso, está dentro de horas de silencio, o (`onlyIfBehind`) la meta semanal no está en riesgo.
- "En riesgo" para `perWeek`: `faltan > 0` y `díasRestantesDeLaSemana ≤ faltan + 1` (contando hoy).
- Acciones en la notificación: **"Hecho"** (registra desde el service worker, `source: "notification"`) y
  **"En 1 h"** (pospone; el servidor reprograma una sola vez).
- Tareas con `remindAt`: notificación con acciones "Hecha" y "Mañana".

### 9.2 Resúmenes

| Resumen                           | Cuándo (por defecto) | Contenido                                                                                 |
| --------------------------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| Diario                            | 21:30                | Puntaje de hoy hasta ahora, hábitos pendientes (máx. 3 nombres), caídas, tareas de mañana |
| Matinal (desactivado por defecto) | 08:00                | Hábitos de hoy, tareas de hoy, vencidas                                                   |
| Semanal (previa)                  | domingo 20:00        | Proyección de la semana y qué falta para el siguiente tier de recompensa                  |
| Semanal (cierre)                  | lunes 08:00          | Puntaje final, recompensas ganadas, saldo de la reserva, mejor/peor hábito                |
| Mensual                           | día 1, 09:00         | Puntaje promedio, mejor semana, tasa por hábito, días limpios, ingresos/egresos del mes   |

Cada resumen tiene también **pantalla propia** (`/resumen/dia/$fecha`, `/resumen/semana/$semana`,
`/resumen/mes/$mes`), a la que abre la notificación.

### 9.3 Reglas generales

- Horas de silencio (por defecto 23:00–07:00): nada se envía; los recordatorios caídos ahí se descartan.
- Tras una caída o reinicio del servidor, solo se envían pendientes con menos de 10 min de retraso (no spamear).
- Idempotencia: cada notificación tiene una clave única (`tipo + entidad + fecha + hora`); nunca se envía dos veces.
- El permiso de notificaciones se pide **desde un botón** (onboarding o Ajustes), nunca al abrir la app.

---

## 10. Finanzas (módulo simple)

No forma parte de los puntos. Objetivo: tener ordenados ingresos y egresos de 2–3 cuentas, sin complejidad contable.

```ts
type Account = {
  id: string;
  name: string;
  kind: "cash" | "bank" | "wallet";
  emoji: string;
  initialBalance: number; // en unidades menores (centavos), entero
  archivedAt: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
type FinanceCategory = {
  id: string;
  name: string;
  emoji: string;
  kind: "income" | "expense";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
type Transaction = {
  id: string;
  type: "income" | "expense" | "transfer";
  accountId: string;
  toAccountId: string | null; // solo transfer
  amount: number; // entero positivo en unidades menores
  categoryId: string | null; // null en transfer
  date: LogicalDate;
  description: string | null; // corto, opcional ("almuerzo")
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};
```

- **Moneda única** (`settings.currency`, código ISO 4217) elegida en el onboarding; formateo con `Intl.NumberFormat("es", { style: "currency", currency })`.
- **Dinero siempre en enteros** (unidades menores). Nunca `float` para montos. Utilidades en `src/domain/money.ts` con tests.
- Saldo de una cuenta = inicial + ingresos − egresos − transferencias salientes + transferencias entrantes.
- Categorías semilla — egresos: Comida, Transporte, Casa, Servicios, Salud, Ocio, Mascotas, Trabajo, Otros ·
  ingresos: Sueldo, Freelance, Otros. Editables.
- Pantalla: tarjetas de cuentas con saldo + total; resumen del mes (ingresos, egresos, neto); egresos por categoría
  (barras horizontales); lista de movimientos agrupada por día; selector de mes.
- **Alta rápida**: hoja inferior con teclado numérico grande, toggle Egreso/Ingreso/Transferencia, chips de cuenta y
  categoría, fecha por defecto hoy. Guardar en ≤ 3 toques.
- El onboarding crea 2–3 cuentas (nombre, tipo, saldo inicial).

---

## 11. Pantallas y navegación

Mobile-first (360–430 px de ancho). Navegación inferior fija de 5 pestañas con safe areas:

**Hoy · Hábitos · Tareas · Progreso · Finanzas**

El repo de Lovable ya tiene pantallas y componentes: **reutilizar y adaptar** lo existente (heatmap, tarjetas,
estilos) antes de crear desde cero. En la Fase 0 el agente documenta el mapeo prototipo → estas pantallas.

### 11.1 Hoy (`/`)

- Cabecera: fecha lógica ("viernes 4 de diciembre"; si es después de medianoche y antes del corte, indicador sutil
  "aún cuenta como ayer"), racha global, anillo con el puntaje de hoy, chip de reserva de recompensas ("◆ 2"), menú
  (Marcar día de descanso, Ajustes).
- **Ahora**: la rutina del bloque actual, con sus pasos tocables (toque = registrar; mantener presionado = valor/editar).
- Resto de hábitos de hoy agrupados por rutina/bloque, y `perWeek` pendientes.
- **Hábitos malos**: fila compacta por hábito quit ("Fumar · 3 días limpios") con botón "Registrar caída".
- **Tareas de hoy**: vencidas arriba, luego línea de tiempo.
- Botón principal **"Revisión rápida"** (abre el mazo, §11.7).
- FAB "+" → hoja con: Tarea · Registro de hábito · Caída · Movimiento.

### 11.2 Hábitos (`/habitos`)

- Heatmap global del puntaje (últimas ~17 semanas, desplazado automáticamente hasta hoy) con leyenda.
- Tarjeta "Esta semana": porcentaje, proyección y progreso hacia los tiers de recompensa.
- Lista de hábitos (buenos / malos) con mini racha y tasa de 30 días.
- `/habitos/$id`: heatmap filtrado al hábito, rachas actual/mejor, tasa 30/90 días, cumplimiento por día de la
  semana, historial editable de registros/caídas, editar, archivar, eliminar.
- `/habitos/nuevo` y edición: hoja con nombre, emoji, bueno/malo, medida, frecuencia, dificultad (con explicación de
  pesos), rutina, recordatorios.
- `/rutinas`: crear/ordenar rutinas y reordenar hábitos dentro (arrastrar).

### 11.3 Tareas (`/tareas`)

Barra de captura rápida arriba; segmentos Hoy · Próximas · Bandeja · Hechas; detalle en hoja con subtareas.
Swipe horizontal en filas: → completar, ← mañana.

### 11.4 Progreso (`/progreso`)

- Tendencias: puntaje diario (30 días, línea) y semanal (12 semanas, barras).
- Por hábito: tasa, rachas, días de la semana con más fallos.
- Hábitos malos: unidades por semana (cubiertas / no cubiertas) vs unidades ganadas; días limpios.
- Recompensas (`/recompensas`): saldo, progreso de la semana, historial, configuración.
- Accesos a resúmenes diario/semanal/mensual.
- Tareas (solo informativo): completadas por semana.

### 11.5 Finanzas (`/finanzas`) — §10.

### 11.6 Ajustes (`/ajustes`, desde la cabecera)

Nombre, zona horaria, hora de corte, límites de bloques, cupo de descansos, umbral de racha global, notificaciones
(permiso, horarios de resúmenes, horas de silencio, prueba), moneda, categorías (tareas y finanzas),
exportar/importar, estado de sincronización (última sync, cambios pendientes, forzar), almacenamiento persistente,
cerrar sesión, versión de la app.

### 11.7 Revisión rápida (`/revision`) — mazo estilo Tinder

- Mazo de tarjetas: la de arriba arrastrable y dos detrás escaladas. Contenido en orden: tareas vencidas → hábitos del
  bloque actual → tareas de hoy por hora → resto de hábitos debidos/perWeek. Los hábitos malos **no** entran.
- Direcciones (con etiqueta y tinte al arrastrar, y botones equivalentes debajo para accesibilidad y uso con una mano):

| Gesto       | Tarea                                             | Hábito                                                |
| ----------- | ------------------------------------------------- | ----------------------------------------------------- |
| → derecha   | Completar                                         | Hecho (check: 1 · duración/cantidad: meta completa)   |
| ← izquierda | Mañana                                            | Hoy no (sale del mazo, sin registro)                  |
| ↑ arriba    | Empezar → `in_progress` + temporizador de enfoque | Temporizador (solo duración); en otros, deshabilitado |
| ↓ abajo     | Descartar                                         | Saltar (vuelve al final del mazo)                     |

- Umbral: 30 % del ancho/alto **o** velocidad > 0,5 px/ms. Bajo el umbral, vuelve con resorte. La rotación es
  proporcional al desplazamiento horizontal (máx. 14°, como el CSS existente).
- Las animaciones de salida usan los keyframes ya definidos (`[data-swipe="right|left|up|down"]`).
- Vibración corta (`navigator.vibrate(10)`) al cruzar el umbral y al confirmar.
- Toast "Deshacer" 5 s tras cada acción (sonner) + botón "Deshacer último".
- `prefers-reduced-motion`: sin rotación ni vuelo; fundido simple.
- Final del mazo: "Listo. Puntaje de hoy: 72 %" con botón a Hoy.

### 11.8 Temporizador de enfoque

Cuenta regresiva del `estimateMin` (tarea) o `targetMin` (hábito). El inicio se guarda en IndexedDB para sobrevivir a
que Android mate la app. Al terminar: vibración + registro de duración (hábito) o pregunta "¿Completaste la tarea?".
Pausar/terminar antes registra los minutos reales.

### 11.9 Login (`/login`) y Onboarding (`/bienvenida`)

- Login: un campo de contraseña, botón "Entrar". Sin usuario. Mensajes de error genéricos.
- Onboarding (saltable, se puede retomar desde Ajustes): nombre → zona horaria + hora de corte → hábitos iniciales
  (§3.3) → recompensa "Cigarrillo" (tiers y tope) → cuentas y moneda → permiso de notificaciones.

---

## 12. Exportar / importar

- **Exportar JSON** completo (`flux-backup-YYYY-MM-DD.json`) con `schemaVersion` y todas las tablas sincronizables.
- **Exportar CSV**: registros de hábitos, tareas, movimientos.
- **Importar JSON**: reemplaza todo; confirmación escribiendo `REEMPLAZAR`; luego sincroniza con el servidor
  (endpoint de reemplazo completo).

---

## 13. Casos borde (todos con test o verificación explícita)

1. Registrar a las 01:30 → cuenta para el día anterior; a las 04:00 → hoy.
2. Lunes 03:00 → la caída cuenta para el domingo y para la semana anterior; el cierre semanal no se dispara hasta las 04:00.
3. Cambio de zona horaria (viaje): los registros existentes no cambian de fecha.
4. Zona con horario de verano (probar `Europe/Madrid` en el cambio de hora) → `logicalDate` correcto.
5. Hábito creado hoy → no afecta días pasados en el heatmap.
6. Cambiar "Ejercitarme" de 3 a 2 veces por semana desde hoy → las semanas anteriores conservan su puntaje.
7. Día sin hábitos activos → celda vacía, no 0 %.
8. Eliminar una caída cubierta → se elimina su `redeem` y el saldo vuelve.
9. Editar una semana ya cerrada → el grant se recalcula sin duplicarse.
10. Usar la app offline 3 días y volver → todo sincroniza, el cierre semanal no se duplica.
11. Dos registros `duration` el mismo día (5 + 7 min, meta 10) → crédito 1, se muestra 12 min.
12. Tarea pospuesta más allá de su plazo → aviso, no bloqueo.
13. Montos: 0,1 + 0,2 en la UI se guardan como 10 + 20 = 30 centavos exactos.
14. Nombres largos, 0 hábitos, 0 tareas, 50 tareas: la UI no se rompe (estados vacíos con una acción clara).
