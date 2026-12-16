/**
 * Compila el service worker tras `vite build` (ARCHITECTURE §7.2).
 *
 * Lee `dist/client` para armar la lista de precache (shell, assets con hash,
 * fuentes, iconos y manifest) y calcula la versión con un hash del contenido,
 * de modo que una build idéntica no fuerza una actualización.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { build } from "esbuild";

const root = process.cwd();
const clientDir = join(root, "dist", "client");

function walk(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) found.push(...walk(full));
    else found.push(full);
  }
  return found;
}

const files = walk(clientDir);

const precache = [
  "/",
  ...files
    .map((file) => `/${relative(clientDir, file).split("\\").join("/")}`)
    .filter((url) => !url.endsWith("/sw.js") && !url.endsWith("/index.html"))
    .filter((url) => /\.(?:js|css|woff2|png|svg|webmanifest)$/u.test(url)),
];

const hash = createHash("sha256");
for (const file of files.sort()) hash.update(readFileSync(file));
const version = hash.digest("hex").slice(0, 12);

await build({
  entryPoints: [join(root, "src", "pwa", "sw.ts")],
  outfile: join(clientDir, "sw.js"),
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  define: {
    __FLUX_VERSION__: JSON.stringify(version),
    __FLUX_PRECACHE__: JSON.stringify(precache),
  },
});

writeFileSync(
  join(clientDir, "sw-version.txt"),
  `${version}\n${precache.length} recursos en precache\n`,
  "utf8",
);

console.log(`sw.js · versión ${version} · ${precache.length} recursos en precache`);
