Actúa como arquitecto y desarrollador senior a cargo de **Flux**, mi app personal de hábitos, recompensas, tareas y
finanzas simples. El repo es un prototipo de Lovable (TanStack Start + React 19 + Tailwind v4) con datos simulados;
a partir de ahora lo desarrollamos solo contigo.

1. Lee completos, en este orden: `CLAUDE.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
2. Explora el repo completo (rutas, componentes, `src/lib/mock-data.ts`, `vite.config.ts`, `src/lib/*`) y
   verifica las versiones instaladas de TanStack Start, Nitro, Vite y Tailwind.
3. Antes de modificar código, respóndeme con un informe breve:
   - el mapa del prototipo → pantallas del SPEC (reutilizar / adaptar / reemplazar / eliminar),
   - contradicciones o huecos que encuentres entre los documentos y el código,
   - riesgos técnicos que veas con las versiones instaladas (Nitro beta, Vite 8, recharts con React 19, etc.).
     Anota el mapa en la Bitácora de `docs/PLAN.md`.
4. Luego ejecuta las fases **0 a 11** en orden, sin esperar mi aprobación entre fases, cumpliendo los criterios de
   aceptación y los checks (`typecheck`, `lint`, `test`, `build`) de cada una, con un commit por fase en la rama
   `flux/v1`. No recortes alcance: quiero la app completa. **No ejecutes la Fase 12** (Raspberry Pi).
5. Si tienes que elegir entre alternativas, elige la más simple coherente con el SPEC y anótala en `docs/DECISIONS.md`.
   Detente a preguntarme solo ante algo irreversible.
6. Al final de cada fase, escribe en la Bitácora qué quedó hecho, qué se desvió y qué está pendiente, para poder
   retomar en otra sesión si el contexto se acaba.
7. Al terminar, dame: un resumen de lo construido, cómo correrlo en local, cómo generar la contraseña y las claves
   VAPID, cómo instalar la PWA en mi Android para probarla, y la lista de cosas que debo verificar a mano en el teléfono.
