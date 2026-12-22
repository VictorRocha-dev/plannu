// Starts the app for the E2E suite: throwaway databases under .e2e/, login off, own build folder and port.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dir = resolve(root, ".e2e");
mkdirSync(dir, { recursive: true });
for (const name of ["plannu.db", "control.db"]) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(resolve(dir, name + suffix), { force: true });
}

const port = process.env.E2E_PORT ?? "5176";
const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", port], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    AUTH_DISABLED: "true",
    PLANNU_DB: resolve(dir, "plannu.db"),
    CONTROL_DATABASE_URL: resolve(dir, "control.db"),
    // Neutralise whatever .env.local sets so nothing reaches the owner's data, Turso or e-mail.
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    OWNER_EMAIL: "",
    NEXT_DIST_DIR: ".e2e/next",
    NEXT_TELEMETRY_DISABLED: "1",
    // The quote providers (brapi, Yahoo, Banco Central) are answered with fixed data: see e2e/stub-market.cjs.
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${resolve(root, "e2e/stub-market.cjs").replaceAll("\\", "/")}`.trim(),
  },
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
