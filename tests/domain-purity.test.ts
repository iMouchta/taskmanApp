import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardia de CLAUDE.md regla 1: `src/domain` es TypeScript puro.
 * Sin React, sin Dexie, sin código de servidor y sin leer el reloj por su cuenta
 * (el "ahora" entra siempre como parámetro).
 */

const DOMAIN = join(process.cwd(), "src", "domain");

const FORBIDDEN_IMPORTS = [
  "react",
  "react-dom",
  "dexie",
  "dexie-react-hooks",
  "better-sqlite3",
  "drizzle-orm",
  "web-push",
  "@tanstack/react-router",
  "@tanstack/react-start",
  "node:fs",
  "node:path",
  "sonner",
  "vaul",
  "recharts",
];

/** Lecturas implícitas del reloj: el dominio recibe `now`, no lo consulta. */
const CLOCK_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: "Date.now()", pattern: /\bDate\.now\s*\(/ },
  { name: "new Date() sin argumentos", pattern: /new Date\s*\(\s*\)/ },
  { name: "performance.now()", pattern: /\bperformance\.now\s*\(/ },
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__") continue;
      out.push(...sourceFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function importsOf(source: string): string[] {
  const specifiers: string[] = [];
  const importRe = /(?:from|import)\s+["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(source)) !== null) {
    specifiers.push(match[1]!);
  }
  return specifiers;
}

describe("pureza de src/domain", () => {
  const files = sourceFiles(DOMAIN);

  it("hay módulos de dominio que revisar", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  it("no importa React, Dexie ni código de servidor", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const specifier of importsOf(source)) {
        if (FORBIDDEN_IMPORTS.includes(specifier)) {
          offenders.push(`${relative(process.cwd(), file)} → ${specifier}`);
        }
        if (specifier.includes("/server/") || specifier.includes("/data/")) {
          offenders.push(`${relative(process.cwd(), file)} → ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no lee el reloj: el 'ahora' entra como parámetro", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      source.split("\n").forEach((line, index) => {
        if (line.trimStart().startsWith("*") || line.trimStart().startsWith("//")) return;
        for (const { name, pattern } of CLOCK_PATTERNS) {
          if (pattern.test(line)) {
            offenders.push(`${relative(process.cwd(), file)}:${index + 1} (${name})`);
          }
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
