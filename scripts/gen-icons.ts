/**
 * Iconos de la PWA (ARCHITECTURE §7.1): monograma "F" sobre el negro del design
 * system (`oklch(0.07 0 0)` ≈ #070707). Uso: pnpm flux:icons
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

const OUT = join(process.cwd(), "public", "icons");
mkdirSync(OUT, { recursive: true });

const BACKGROUND = "#070707";
const FOREGROUND = "#f2f2f2";
const ACCENT = "#6ee7a8";

/** El monograma se dibuja en SVG; `safe` deja margen para el recorte maskable. */
function monogram(size: number, safe: number): string {
  const inner = size * (1 - safe * 2);
  const offset = size * safe;
  const stroke = Math.max(2, Math.round(inner * 0.08));
  const fontSize = Math.round(inner * 0.72);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${BACKGROUND}"/>
  <rect x="${offset}" y="${offset}" width="${inner}" height="${inner}" rx="${inner * 0.18}"
        fill="none" stroke="${FOREGROUND}" stroke-opacity="0.14" stroke-width="${stroke / 2}"/>
  <text x="50%" y="50%" dy="0.34em" text-anchor="middle"
        font-family="'Major Mono Display','JetBrains Mono',monospace"
        font-size="${fontSize}" fill="${FOREGROUND}">f</text>
  <circle cx="${size - offset - inner * 0.14}" cy="${offset + inner * 0.16}" r="${inner * 0.055}" fill="${ACCENT}"/>
</svg>`;
}

async function png(size: number, safe: number, name: string): Promise<void> {
  const buffer = await sharp(Buffer.from(monogram(size, safe))).png().toBuffer();
  writeFileSync(join(OUT, name), buffer);
  console.log(`${name} · ${size}×${size}`);
}

// Maskable: 20 % de margen para que Android pueda recortar en cualquier forma.
await png(192, 0.12, "icon-192.png");
await png(512, 0.12, "icon-512.png");
await png(512, 0.2, "maskable-512.png");
writeFileSync(join(OUT, "icon.svg"), monogram(512, 0.12), "utf8");
console.log("icon.svg");
