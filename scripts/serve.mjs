/**
 * Servidor Node para la app ya compilada (ARCHITECTURE §6.1).
 *
 * La versión instalada de TanStack Start compila a `dist/server/server.js`, un
 * entry con `fetch(request)`. Esto lo expone sobre `node:http` y sirve los
 * estáticos de `dist/client`, que es lo que corre en la Raspberry Pi.
 *
 * Uso: pnpm build && pnpm start
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";

const root = process.cwd();
const clientDir = join(root, "dist", "client");
const port = Number(process.env.PORT ?? 3000);

const { default: entry } = await import(join(root, "dist", "server", "server.js"));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

function staticFile(pathname) {
  if (pathname.includes("..")) return null;
  const file = join(clientDir, normalize(pathname));
  if (!file.startsWith(clientDir) || !existsSync(file)) return null;
  const stats = statSync(file);
  return stats.isFile() ? { file, size: stats.size } : null;
}

const server = createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url ?? "/", `http://${incoming.headers.host ?? "localhost"}`);

  // Estáticos primero: nunca pasan por el render.
  if (incoming.method === "GET" || incoming.method === "HEAD") {
    const asset = staticFile(url.pathname);
    if (asset) {
      const immutable = url.pathname.startsWith("/assets/");
      outgoing.writeHead(200, {
        "content-type": MIME[extname(asset.file)] ?? "application/octet-stream",
        "content-length": asset.size,
        "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
      });
      if (incoming.method === "HEAD") {
        outgoing.end();
        return;
      }
      createReadStream(asset.file).pipe(outgoing);
      return;
    }
  }

  const body =
    incoming.method === "GET" || incoming.method === "HEAD"
      ? undefined
      : Readable.toWeb(incoming);

  const request = new Request(url, {
    method: incoming.method,
    headers: incoming.headers,
    body,
    duplex: body ? "half" : undefined,
  });

  try {
    const response = await entry.fetch(request, {}, {});
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body);
      nodeStream.pipe(outgoing);
    } else {
      outgoing.end();
    }
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    outgoing.end("Error del servidor");
  }
});

server.listen(port, () => {
  console.log(`flux escuchando en http://localhost:${port}`);
});
