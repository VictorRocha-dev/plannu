import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The landing page is what a signed-out visitor sees, so it needs the app with the sign-in ON and no API: the main e2e stack
// runs with the login off (AUTH_DISABLED) and shows the overview at "/". This config starts only the Next app, with the
// public links and the company data unset, which also covers the "Código em breve" and hidden-footer states.
const PORT = Number(process.env.E2E_PORT ?? 5216);

function localChromium(): string | undefined {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(cache)) return undefined;
  const exe = process.platform === "win32" ? ["chrome-win64", "chrome.exe"] : process.platform === "darwin" ? [] : ["chrome-linux64", "chrome"];
  const revisions = readdirSync(cache)
    .map((name) => /^chromium-(\d+)$/.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]))
    .sort((a, b) => b - a);
  for (const revision of revisions) {
    const path = join(cache, `chromium-${revision}`, ...exe);
    if (exe.length && existsSync(path)) return path;
  }
  return undefined;
}

export default defineConfig({
  testDir: "./e2e-landing",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, locale: "pt-BR", timezoneId: "America/Sao_Paulo", viewport: { width: 1440, height: 900 }, launchOptions: { executablePath: localChromium() } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      AUTH_DISABLED: "false",
      AUTH_SECRET: "landing-e2e-secret",
      AUTH_URL: `http://localhost:${PORT}`,
      NEXT_DIST_DIR: ".e2e/next-lp",
      NEXT_PUBLIC_SOURCE_URL: "",
      NEXT_PUBLIC_DEMO_URL: "",
      DEMO_CLIENT_SECRET: "",
      NEXT_PUBLIC_SITE_URL: "",
      COMPANY_RAZAO_SOCIAL: "",
      COMPANY_CNPJ: "",
      COMPANY_EMAIL_CONTATO: "",
      COMPANY_EMAIL_ENCARREGADO: "",
      COMPANY_ENDERECO: "",
    },
  },
});
