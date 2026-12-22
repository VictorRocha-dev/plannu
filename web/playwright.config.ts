import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Port 5175 is the owner's dev server; the suite has its own stack, with a throwaway Postgres, the Spring API and the app (see e2e/serve-api.mjs).
const PORT = Number(process.env.E2E_PORT ?? 5176);

/**
 * Chromium already on this machine. Playwright's own revision is used when it is installed; otherwise the newest
 * chromium-* folder of the Playwright cache (or E2E_CHROMIUM_PATH). Nothing is ever downloaded.
 */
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
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // One shared database and tests that build on each other's data: a single worker, in file order.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  reporter: [["list"], ["html", { open: "never" }]],
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}-{platform}{ext}",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The cookie notice was already read, so it never covers a button.
    storageState: { cookies: [{ name: "plannu_cookies", value: "1", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] },
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    launchOptions: { executablePath: localChromium() },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: "node e2e/serve-api.mjs",
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    // Postgres, the API (Flyway on an empty database) and the Next app have to come up first.
    timeout: 300_000,
    env: { E2E_PORT: String(PORT) },
  },
});
