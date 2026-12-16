import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: "domain",
          environment: "node",
          include: [
            "src/domain/**/*.test.ts",
            "src/data/**/*.test.ts",
            "src/server/**/*.test.ts",
            "tests/**/*.test.ts",
          ],
          setupFiles: ["./tests/setup-node.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: [
            "src/components/**/*.test.tsx",
            "src/routes/**/*.test.tsx",
            "src/data/**/*.test.tsx",
            "src/hooks/**/*.test.ts?(x)",
            "src/pwa/**/*.test.ts?(x)",
          ],
          setupFiles: ["./tests/setup-ui.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/domain/**/*.ts"],
      exclude: ["src/domain/**/*.test.ts", "src/domain/__tests__/**"],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});
