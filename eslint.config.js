import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist", ".output", "coverage", "prototipo", "src/routeTree.gen.ts", "node_modules"],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start no usa el paquete `server-only` de Next.js. Pon el módulo en src/server/ o márcalo con @tanstack/react-start/server-only.",
            },
          ],
        },
      ],
      // Reglas de fechas: toda fecha lógica pasa por src/domain/time.ts (SPEC §2).
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='slice'][callee.object.callee.property.name='toISOString']",
          message:
            "Prohibido `toISOString().slice(0, 10)` para fechas locales: usa logicalDate() de src/domain/time.ts (SPEC §2.3).",
        },
        {
          selector:
            "NewExpression[callee.name='Date'][arguments.length=1] > Literal.arguments[value=/^\\d{4}-\\d{2}-\\d{2}$/]",
          message:
            'Prohibido `new Date("YYYY-MM-DD")` (se interpreta en UTC): usa las utilidades de src/domain/time.ts (SPEC §2.3).',
        },
      ],
    },
  },
  {
    // src/domain/time.ts es el único lugar donde se tocan las primitivas de fecha.
    files: ["src/domain/time.ts", "src/domain/__tests__/time.test.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
);
