import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Configuración explícita: reemplaza al preset @lovable.dev/vite-tanstack-config (DECISIONS D-007, D-015).
export default defineConfig({
  // El alias "@/*" sale de tsconfig.json (Vite 8 lo resuelve de forma nativa).
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart({
      // src/server.ts envuelve el server entry para capturar errores de SSR.
      server: { entry: "server" },
    }),
    viteReact(),
  ],
  server: {
    host: true,
    port: 5173,
  },
  // better-sqlite3 es un módulo nativo: Vite no debe intentar empaquetarlo.
  ssr: {
    external: ["better-sqlite3"],
  },
  optimizeDeps: {
    exclude: ["better-sqlite3"],
  },
});
