import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardia de SPEC §2.3: las fechas lógicas se construyen y formatean solo en
 * `src/domain/time.ts`. Esta prueba acompaña a la regla `no-restricted-syntax`
 * de ESLint y cubre también los casos que el AST no detecta (plantillas, etc.).
 */

const SRC = join(process.cwd(), "src");
const ALLOWED = new Set([
  "src/domain/time.ts",
  // El test de time.ts demuestra a propósito el antipatrón para contrastarlo.
  "src/domain/__tests__/time.test.ts",
]);

const FORBIDDEN: Array<{ name: string; pattern: RegExp }> = [
  {
    name: "toISOString().slice(...) para fechas locales",
    pattern: /toISOString\(\)\s*\.\s*(slice|substring|substr)\s*\(/,
  },
  {
    name: 'new Date("YYYY-MM-DD") sin hora explícita',
    pattern: /new Date\(\s*["'`]\d{4}-\d{2}-\d{2}["'`]\s*\)/,
  },
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".gen.ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("reglas de fechas", () => {
  const files = sourceFiles(SRC).filter(
    (f) => !ALLOWED.has(relative(process.cwd(), f).replaceAll("\\", "/")),
  );

  it("encuentra archivos que revisar", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const { name, pattern } of FORBIDDEN) {
    it(`ningún archivo usa ${name}`, () => {
      const offenders: string[] = [];
      for (const file of files) {
        const text = readFileSync(file, "utf8");
        text.split("\n").forEach((line, i) => {
          if (pattern.test(line)) {
            offenders.push(`${relative(process.cwd(), file)}:${i + 1}`);
          }
        });
      }
      expect(offenders).toEqual([]);
    });
  }
});
