# Flux

App personal de hábitos buenos y malos con puntaje diario, recompensas semanales acumulables, tareas con plazo y
finanzas simples. PWA para Android, **offline-first**, con servidor propio (Node + SQLite).

Un solo usuario, una sola contraseña, ninguna cuenta en la nube. La app funciona entera sin conexión y sincroniza con
tu servidor cuando lo alcanza.

- Producto y reglas de negocio: [`docs/SPEC.md`](docs/SPEC.md)
- Stack, estructura y modelo de datos: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Fases y bitácora: [`docs/PLAN.md`](docs/PLAN.md) · Decisiones: [`docs/DECISIONS.md`](docs/DECISIONS.md)

## Correr en local

Requiere Node 22 y pnpm.

```bash
pnpm install
pnpm dev          # http://localhost:5173 — recarga en caliente
```

En desarrollo la base local se siembra sola y se genera un historial de 120 días para ver las pantallas con datos.
Sin `FLUX_PASSWORD_HASH` el servidor acepta la contraseña `dev`.

Para probar lo que realmente corre en el teléfono (service worker, offline, `/api/*`):

```bash
pnpm build        # compila la app y el service worker
pnpm start        # http://localhost:3000
```

## Scripts

| Script                   | Qué hace                                                            |
| ------------------------ | ------------------------------------------------------------------- |
| `pnpm dev`               | Servidor de desarrollo                                               |
| `pnpm build`             | Compila la app y, después, el service worker (`scripts/build-sw.ts`) |
| `pnpm start`             | Sirve lo compilado sobre Node (`scripts/serve.mjs`)                  |
| `pnpm typecheck`         | `tsc --noEmit`                                                       |
| `pnpm lint` · `format`   | ESLint · Prettier                                                    |
| `pnpm test`              | Vitest (dominio en Node, UI en jsdom)                                |
| `pnpm e2e`               | Smoke de Playwright en viewport móvil                                |
| `pnpm flux:hash-password`| Genera el hash scrypt de tu contraseña                               |
| `pnpm flux:vapid`        | Genera el par de claves Web Push                                     |
| `pnpm flux:icons`        | Regenera los iconos de la PWA                                        |
| `pnpm flux:backup`       | Copia la base SQLite a `FLUX_DATA_DIR/backups`                       |

Antes de dar algo por terminado: `typecheck`, `lint`, `test` y `build` en verde.

## Variables de entorno

Copia `.env.example` a `.env` (que no se sube al repo) y rellena lo que uses.

| Variable                                                  | Para qué                                                       |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| `FLUX_DATA_DIR`                                            | Dónde viven la base SQLite, los logs y los respaldos            |
| `FLUX_PASSWORD_HASH`                                       | Hash scrypt de la contraseña única. **Obligatorio en producción** |
| `FLUX_SESSION_DAYS`                                        | Duración de la sesión (renovación deslizante). Por defecto 90   |
| `FLUX_VAPID_PUBLIC` · `FLUX_VAPID_PRIVATE` · `FLUX_VAPID_SUBJECT` | Web Push. Sin ellas, la app funciona pero no avisa     |
| `FLUX_PUBLIC_ORIGIN`                                       | Origen público, para cookies y push                             |
| `FLUX_SCHEDULER`                                           | `0` apaga el tick de notificaciones (desarrollo, restauraciones) |
| `PORT`                                                     | Puerto de `pnpm start`. Por defecto 3000                        |

### Generar la contraseña

```bash
pnpm flux:hash-password 'tu-contraseña'
# imprime: FLUX_PASSWORD_HASH=scrypt$16384$8$1$...
```

Copia esa línea tal cual en tu `.env`. La contraseña nunca se guarda: solo su hash scrypt, que se compara en tiempo
constante. Cinco intentos fallidos en 15 minutos bloquean el login con espera creciente.

### Generar las claves de notificación

```bash
pnpm flux:vapid
# imprime las tres líneas FLUX_VAPID_* para tu .env
```

Reinicia el servidor después. En Ajustes → Notificaciones aparecerá el botón para activarlas y el de enviar una
notificación de prueba. Si cambias las claves, los dispositivos ya suscritos dejan de recibir avisos y hay que volver
a activarlas desde cada uno.

## Instalar la PWA en Android

1. Sirve la app por **HTTPS** o por `localhost`: Chrome no instala ni registra service workers en HTTP plano. Lo
   habitual es exponerla por Tailscale (`https://flux.tu-tailnet.ts.net`).
2. Abre la URL en Chrome e inicia sesión con tu contraseña.
3. Ve a **Ajustes → La app → Instalar**. Si el botón aparece apagado, usa el menú ⋮ de Chrome → _Instalar app_ o
   _Añadir a la pantalla principal_.
4. Abre Flux desde el ícono de la pantalla de inicio: se abre a pantalla completa, sin barra del navegador.
5. En **Ajustes → La app → Proteger mis datos** concede el almacenamiento persistente, para que Android no borre la
   base local al quedarse sin espacio.
6. En **Ajustes → Notificaciones → Activar notificaciones** concede el permiso (solo se pide desde ese botón) y
   comprueba con _Enviar notificación de prueba_.

Mantener pulsado el ícono de Flux ofrece los atajos del manifest: nueva tarea, registrar caída, revisión rápida y
nuevo movimiento.

## Verificación manual en el teléfono

Una pasada de diez minutos que cubre lo que los tests no pueden ver:

- [ ] **Instalación**: el ícono queda en la pantalla de inicio y la app abre sin barra del navegador.
- [ ] **Onboarding**: nombre, hora de corte, hábitos, recompensa, moneda y cuentas; "Saltar" también termina.
- [ ] **Registrar**: un toque en la casilla marca el hábito; mantener pulsado abre la hoja de valor y fecha.
- [ ] **Caída**: regístrala y cúbrela con la reserva; el saldo baja y el día no resta.
- [ ] **Deshacer**: cualquier acción destructiva o swipe ofrece deshacer, y funciona.
- [ ] **Madrugada**: a la 01:00 la cabecera dice "aún cuenta como ayer" y lo registrado va al día anterior.
- [ ] **Offline (modo avión)**: abre la app instalada, registra un hábito y crea una tarea; todo responde al instante.
- [ ] **Volver online**: desactiva el modo avión; en Ajustes → Sincronización no quedan cambios pendientes.
- [ ] **Notificaciones**: llega la de prueba; "Hecho" desde la notificación marca el hábito aunque la app esté cerrada.
- [ ] **Recordatorio real**: pon uno a dos minutos vista y comprueba que llega y que respeta las horas de silencio.
- [ ] **Resumen diario**: a la hora configurada llega y, al tocarlo, abre `/resumen/dia/…` con los mismos números.
- [ ] **Cierre semanal**: el lunes temprano aparece la hoja del cierre con las recompensas de la semana.
- [ ] **Finanzas**: un egreso en tres toques; una transferencia no cambia el total.
- [ ] **Gestos**: swipe en tareas (→ completar, ← mañana) y mazo de revisión; cada gesto tiene su botón equivalente.
- [ ] **Táctil**: nada queda por debajo de 44 px ni bajo la barra de gestos de Android.
- [ ] **Actualización**: publica una versión nueva; aparece el aviso "Nueva versión disponible · Actualizar".
- [ ] **Copia**: Ajustes → Datos → Exportar JSON descarga el archivo; los CSV abren bien en una hoja de cálculo.

## Estructura

```
src/domain/     Reglas puras: puntaje, rachas, recompensas, recordatorios, resúmenes, dinero, tiempo
src/data/       Dexie, repos con outbox, hooks de lectura, sync y siembra
src/server/     API /api/*, SQLite con Drizzle, sesión, push y scheduler
src/components/ UI por área (habits, tasks, rewards, finance, progress, layout, ui)
src/routes/     Pantallas (rutas client-only)
src/pwa/        Service worker, registro, instalación y notificaciones del cliente
e2e/            Smoke de Playwright
```

El dominio no sabe de React, de Dexie ni del servidor, y nunca lee el reloj: el "ahora" entra como parámetro. Por eso
cliente y servidor calculan exactamente lo mismo.

## Despliegue

La Raspberry Pi tras Tailscale es la **Fase 12** de `docs/PLAN.md` y aún no está ejecutada. En cualquier máquina
basta con `pnpm build && pnpm start` detrás de un proxy con TLS, con `.env` relleno y `FLUX_DATA_DIR` en un disco que
se respalde.
