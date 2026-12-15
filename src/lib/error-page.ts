/**
 * Página de error servida cuando el SSR del shell falla por completo.
 * HTML autocontenido (sin CSS del bundle), en español y con la paleta noir.
 */
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Esta pantalla no cargó</title>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <style>
      body { font: 15px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; background: #0d0d0d; color: #f5f5f5; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 24rem; width: 100%; text-align: center; padding: 2rem 1rem; }
      h1 { font-size: 1rem; margin: 0 0 0.5rem; }
      p { color: #9e9e9e; margin: 0 0 1.5rem; font-size: 0.875rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { min-height: 44px; padding: 0.625rem 1rem; border-radius: 0.5rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #f5f5f5; color: #0d0d0d; }
      .secondary { background: transparent; color: #f5f5f5; border-color: rgba(255,255,255,0.12); }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Esta pantalla no cargó</h1>
      <p>Algo falló por nuestra parte. Tus datos están a salvo en el dispositivo.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Reintentar</button>
        <a class="secondary" href="/">Ir al inicio</a>
      </div>
    </div>
  </body>
</html>`;
}
