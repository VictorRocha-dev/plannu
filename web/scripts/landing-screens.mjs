// Photographs the real app for the landing page, in light and dark, on desktop and phone, into src/features/landing/screens.
//
//   node scripts/landing-screens.mjs                   starts everything it needs, takes every screen and stops it
//   node scripts/landing-screens.mjs --only=budget     one screen (comma separated for more)
//   node scripts/landing-screens.mjs --serve           only starts the stack and leaves it running (/ is the landing page, /demo the app)
//   SCREENS_URL=http://localhost:3000 node scripts/...  uses an app that is already running with its demo switched on
//
// The data is the example account of the demo (api/, module demo): a fictional person, written by the API when it starts.
// Nothing is read from web/data. The stack is the one of the E2E suite (e2e/serve-api.mjs: throwaway Postgres, token issuer,
// fixed market data), so the same variables apply: E2E_JAVA and E2E_API_JAR. SCREENS_PORT is the port of the app (5216).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const OUT = resolve(root, "src/features/landing/screens");
const PORT = process.env.SCREENS_PORT ?? "5216";
const only = process.argv.find((arg) => arg.startsWith("--only="))?.slice(7).split(",");

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** `path` is an address, or a function that finds one in the open app; `prepare` leaves the screen as the picture wants it. */
const SCREENS = [
  { name: "overview", path: "/", phone: true },
  { name: "transactions", path: "/lancamentos" },
  { name: "bill", path: (page) => firstLink(page, "/", /^\/cartoes\/[^/]+$/), phone: true },
  { name: "budget", path: "/orcamento", phone: true },
  { name: "reserve", path: "/reserva", phone: true },
  { name: "investments", path: "/investimentos", phone: true, prepare: (page) => page.getByText("Evolução", { exact: true }).first().click() },
  { name: "reports", path: "/relatorios" },
];

/** Things that belong to development or to the demo visit, never to a picture of the product. */
const HIDE = `
  nextjs-portal, [aria-label="Aviso da demonstração"], #nprogress { display: none !important; }
  *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; caret-color: transparent !important; }
  * { scrollbar-width: none !important; }
`;

function localChromium() {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), "AppData", "Local", "ms-playwright");
  if (process.platform !== "win32" || !existsSync(cache)) return undefined;
  const newest = readdirSync(cache).map((name) => Number(/^chromium-(\d+)$/.exec(name)?.[1] ?? 0)).sort((a, b) => b - a)[0];
  const exe = join(cache, `chromium-${newest}`, "chrome-win64", "chrome.exe");
  return existsSync(exe) ? exe : undefined;
}

async function firstLink(page, from, pattern) {
  await page.goto(from, { waitUntil: "networkidle" });
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  const found = hrefs.find((href) => pattern.test(href));
  if (!found) throw new Error(`no link like ${pattern} in ${from}`);
  return found;
}

// ---------------------------------------------------------------- the stack

const children = [];
const stopAll = () => {
  for (const child of children.splice(0).reverse()) {
    if (child.exitCode !== null) continue;
    // The API stack closes by itself, with its container, when its stdin closes.
    if (child.stdin) child.stdin.end();
    else if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
};

function startApi() {
  const child = spawn(process.execPath, [resolve(root, "e2e/serve-api.mjs")], {
    cwd: root,
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, E2E_SKIP_WEB: "1", E2E_PORT: PORT, E2E_EXIT_ON_STDIN_CLOSE: "1" },
  });
  children.push(child);
  return new Promise((done, fail) => {
    let text = "";
    child.stdout.on("data", (chunk) => {
      text += chunk;
      const line = /E2E_API_READY (\{.*\})/.exec(text);
      if (line) done(JSON.parse(line[1]));
    });
    child.on("exit", (code) => fail(new Error(`the API stack stopped (${code})`)));
  });
}

async function startWeb({ apiUrl, issuer }) {
  const url = `http://localhost:${PORT}`;
  const dir = resolve(root, ".e2e", "screens");
  mkdirSync(dir, { recursive: true });
  const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", PORT], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      AUTH_DISABLED: "",
      AUTH_SECRET: "landing-screens",
      AUTH_URL: url,
      AUTH_KEYCLOAK_ID: "plannu-web",
      AUTH_KEYCLOAK_SECRET: "unused",
      AUTH_KEYCLOAK_ISSUER: issuer,
      DEMO_CLIENT_ID: "plannu-demo",
      DEMO_CLIENT_SECRET: "e2e-demo-secret",
      API_URL: apiUrl,
      E2E_TOKEN_URL: "",
      PLANNU_DB: resolve(dir, "plannu.db"),
      CONTROL_DATABASE_URL: resolve(dir, "control.db"),
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      OWNER_EMAIL: "",
      NEXT_DIST_DIR: ".e2e/next-lp",
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_OPTIONS: `--require=${resolve(root, "e2e/stub-market.cjs").replaceAll("\\", "/")}`,
    },
  });
  children.push(child);
  for (const until = Date.now() + 180_000; ; ) {
    if ((await fetch(`${url}/login`, { redirect: "manual" }).catch(() => null))?.status < 500) return url;
    if (child.exitCode !== null || Date.now() > until) throw new Error("the app did not start");
    await new Promise((r) => setTimeout(r, 500));
  }
}

// ---------------------------------------------------------------- the pictures

async function shoot(browser, base, device) {
  const phone = device === "phone";
  const context = await browser.newContext({ baseURL: base, viewport: phone ? PHONE : DESKTOP, deviceScaleFactor: phone ? 3 : 2, isMobile: phone, hasTouch: phone, locale: "pt-BR", timezoneId: "America/Sao_Paulo", reducedMotion: "reduce" });
  await context.addCookies([{ name: "plannu_cookies", value: "1", url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  page.setDefaultNavigationTimeout(120_000);
  await page.goto("/demo");
  for (const screen of SCREENS) {
    if ((phone && !screen.phone) || (only && !only.includes(screen.name))) continue;
    const path = typeof screen.path === "function" ? await screen.path(page) : screen.path;
    for (const theme of ["light", "dark"]) {
      // The app reads its theme from this cookie, so its own switch is in the right position too.
      await context.addCookies([{ name: "plannu_theme", value: theme, url: base }]);
      await page.goto(path, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: HIDE });
      await screen.prepare?.(page);
      // The way out of the demo is not part of the product.
      for (const exit of await page.getByRole("button", { name: "Sair da demonstração" }).all()) await exit.evaluate((el) => (el.style.visibility = "hidden"));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      const file = `${screen.name}${phone ? "-phone" : ""}-${theme}.webp`;
      await sharp(await page.screenshot()).webp({ quality: 90, effort: 6 }).toFile(resolve(OUT, file));
      console.log(file);
    }
  }
  await context.close();
}

let browser;
try {
  mkdirSync(OUT, { recursive: true });
  const base = process.env.SCREENS_URL ?? (await startWeb(await startApi()));
  if (process.argv.includes("--serve")) {
    console.log(`ready at ${base}`);
    process.once("SIGINT", stopAll);
    await new Promise((done) => children[0].once("exit", done));
  }
  browser = await chromium.launch({ executablePath: localChromium() });
  await shoot(browser, base, "desktop");
  await shoot(browser, base, "phone");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  stopAll();
}
