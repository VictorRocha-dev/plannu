import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve(__dirname, "src"), "server-only": resolve(__dirname, "test/server-only.ts") } },
  test: {
    // Never the real databases.
    env: { PLANNU_DB: ":memory:", CONTROL_DATABASE_URL: ":memory:" },
    include: ["test/**/*.test.ts"],
    // next-auth imports "next/server" without an extension; inlined, Vite resolves it.
    server: { deps: { inline: ["next-auth"] } },
  },
});
