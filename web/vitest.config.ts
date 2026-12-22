import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve(__dirname, "src"), "server-only": resolve(__dirname, "test/server-only.ts") } },
  test: {
    include: ["test/**/*.test.ts"],
    // next-auth imports "next/server" without an extension; inlined, Vite resolves it.
    server: { deps: { inline: ["next-auth"] } },
    // Floors at today's numbers: coverage may rise, never fall. Raise them when it rises.
    // Screens are covered by the Playwright tests in e2e/, so the global line number stays low.
    coverage: {
      provider: "v8",
      include: ["src/**"],
      reporter: ["text-summary", "html"],
      thresholds: {
        lines: 35.2,
        statements: 35.2,
        branches: 88.2,
        functions: 79.45,
        "src/domain/**": { lines: 99.5, statements: 99.5 },
      },
    },
  },
});
