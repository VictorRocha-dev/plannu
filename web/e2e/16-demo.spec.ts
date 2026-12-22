import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";

// The live demo, the whole visit: /demo opens the example account without a login, every screen opens, a change shows the
// invitation and saves nothing, "Sair da demonstração" ends at the landing page, and a person already signed in is left alone.
// The suite's own app skips the sign-in (AUTH_DISABLED), so the demo needs a second app with the real one, on the same API;
// its token comes from the issuer's client_credentials route, like Keycloak's for the client plannu-demo.
// SHOTS_DIR (optional): where the screenshots of the visit are saved.

const root = process.cwd();
const SECRET = "e2e-demo-auth-secret";
const SOURCE = "https://github.com/example/plannu";
const SHOTS = process.env.SHOTS_DIR;

let web: ChildProcess | undefined;
let base = "";
let dir = "";

async function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => done(port));
    });
  });
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: resolve(SHOTS, `demo-${name}.png`) });
};

const sessionName = "authjs.session-token";
const forgedSession = (token: Record<string, unknown>) => encode({ token, secret: SECRET, salt: sessionName, maxAge: 3600 });

test.describe("a visit to the demo", () => {
  test.describe.configure({ mode: "serial", timeout: 300_000 });

  test.beforeAll(async () => {
    const harness = JSON.parse(readFileSync(resolve(root, ".e2e", `harness-${process.env.E2E_PORT ?? "5176"}.json`), "utf8")) as { apiUrl: string; tokenUrl: string };
    const issuer = harness.tokenUrl.replace(/\/token$/, "");
    const port = await freePort();
    base = `http://localhost:${port}`;
    dir = resolve(root, ".e2e", `demo-${port}`);
    mkdirSync(dir, { recursive: true });
    web = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", String(port)], {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        AUTH_DISABLED: "",
        AUTH_SECRET: SECRET,
        AUTH_URL: base,
        AUTH_KEYCLOAK_ID: "plannu-web",
        AUTH_KEYCLOAK_SECRET: "unused-in-this-spec",
        AUTH_KEYCLOAK_ISSUER: issuer,
        DEMO_CLIENT_ID: "plannu-demo",
        DEMO_CLIENT_SECRET: "e2e-demo-secret",
        API_URL: harness.apiUrl,
        E2E_TOKEN_URL: "",
        NEXT_PUBLIC_SOURCE_URL: SOURCE,
        NEXT_DIST_DIR: `.e2e/next-demo-${port}`,
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${resolve(root, "e2e/stub-market.cjs").replaceAll("\\", "/")}`.trim(),
      },
    });
    const until = Date.now() + 120_000;
    for (;;) {
      try {
        if ((await fetch(`${base}/login`, { redirect: "manual" })).status < 500) break;
      } catch {
        /* not up yet */
      }
      if (Date.now() > until || web.exitCode !== null) throw new Error("the demo app did not start");
      await new Promise((r) => setTimeout(r, 500));
    }
  });

  test.afterAll(() => {
    if (web?.pid && web.exitCode === null) {
      try {
        if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(web.pid), "/T", "/F"], { stdio: "ignore" });
        else web.kill("SIGTERM");
      } catch {
        /* already gone */
      }
    }
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  test("opens with no login, shows every screen, and the bar says nothing is saved", async ({ page }) => {
    await page.goto(`${base}/demo`);
    await expect(page).toHaveURL(`${base}/`);
    const bar = page.getByRole("region", { name: "Aviso da demonstração" });
    await expect(bar).toContainText("Você está na demonstração. Nada é salvo.");
    await expect(bar.getByRole("link", { name: /Ver no GitHub/ })).toHaveAttribute("href", SOURCE);
    await expect(bar.getByRole("button", { name: "Criar conta" })).toBeVisible();

    // The example account is full, and the person is the persona, not the token's subject.
    await expect(page.getByText("Minhas contas", { exact: true })).toBeVisible();
    await expect(page.locator("aside").getByText("Marina Teixeira")).toBeVisible();
    await expect(page.locator("aside").getByText("Conta de exemplo")).toBeVisible();
    await expect(page.getByText("Conta corrente").first()).toBeVisible();
    await shot(page, "overview-light");

    // What makes no sense here is not in the menu.
    await expect(page.getByRole("link", { name: "Minha conta" })).toHaveCount(0);
    await expect(page.locator("aside").getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sair da demonstração" }).first()).toBeVisible();

    for (const path of ["/lancamentos", "/agenda", "/relatorios", "/orcamento", "/reserva", "/investimentos", "/contas", "/cartoes", "/categorias", "/tags", "/configuracoes"]) {
      await page.goto(`${base}${path}`);
      await expect(page.getByRole("region", { name: "Aviso da demonstração" }), path).toBeVisible();
      await expect(page.getByText("Não foi possível abrir esta página"), path).toHaveCount(0);
      await expect(page.locator("main h1").first(), path).toBeVisible();
    }
    await page.goto(`${base}/lancamentos`);
    await expect(page.getByText("Salário").first()).toBeVisible();
    await shot(page, "transactions");
    await page.goto(`${base}/reserva`);
    await shot(page, "reserve");
    await page.goto(`${base}/investimentos`);
    await shot(page, "investments");

    // Configurações has neither the plan nor Open Finance, and the pages themselves send back to the app.
    await page.goto(`${base}/contas`);
    const tabs = page.getByRole("navigation", { name: "Seções das configurações" });
    await expect(tabs.getByRole("link", { name: "Contas" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await expect(tabs.getByRole("link", { name: "Open Finance" })).toHaveCount(0);
    for (const path of ["/assinatura", "/conta", "/open-finance", "/onboarding"]) {
      await page.goto(`${base}${path}`);
      // The first visit compiles the page (dev server), so it can take a while.
      await expect(page, path).toHaveURL(`${base}/`, { timeout: 60_000 });
    }
  });

  test("trying to save opens the invitation, not an error, and nothing is stored", async ({ page }) => {
    await page.goto(`${base}/demo`);
    const name = `Conta Nova ${Date.now().toString(36).slice(-5)}`;
    await page.goto(`${base}/contas`);
    await page.getByRole("button", { name: "Nova conta" }).click();
    await page.getByPlaceholder("Insira um nome para identificar esta conta").fill(name);
    await page.getByRole("button", { name: "Criar nova conta" }).click();

    const invitation = page.getByRole("dialog", { name: "Isto é uma demonstração" });
    await expect(invitation).toBeVisible();
    await expect(invitation.getByText("Hospedar no seu servidor")).toBeVisible();
    await expect(invitation.getByRole("link", { name: /Ver no GitHub/ })).toHaveAttribute("href", SOURCE);
    await expect(invitation.getByText("Plannu Cloud")).toBeVisible();
    await expect(invitation.getByRole("button", { name: "Criar conta" })).toBeVisible();
    await shot(page, "invitation");
    await invitation.getByRole("button", { name: "Continuar olhando" }).click();
    await expect(invitation).toHaveCount(0);

    // No error toast, and the name was never stored.
    await expect(page.getByRole("status").filter({ hasText: "Esta é uma demonstração" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto(`${base}/contas`);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  });

  test("works on a phone, in the dark, and the bar and the invitation fit", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`${base}/demo`);
    await expect(page.getByRole("region", { name: "Aviso da demonstração" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot(page, "mobile-light");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await shot(page, "mobile-dark");
    await page.setViewportSize({ width: 1280, height: 900 });
    await shot(page, "desktop-dark");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
  });

  test("Sair da demonstração ends the visit and lands on the landing page", async ({ page }) => {
    await page.goto(`${base}/demo`);
    await page.locator("aside").getByRole("button", { name: "Sair da demonstração" }).click();
    await expect(page).toHaveURL(`${base}/`);
    await expect(page.getByRole("region", { name: "Aviso da demonstração" })).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    // The visit is over: the app asks for a login again (the proxy sends to /login; Keycloak itself is not part of this stack).
    const response = await page.request.get(`${base}/lancamentos`, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toContain("/login");
  });

  test("Entrar goes to the real login even while a demo visit is still open", async ({ page, context }) => {
    // The tab of the demo was closed without "Sair da demonstração": its cookie is still there.
    await page.goto(`${base}/demo`);
    await expect(page.getByRole("region", { name: "Aviso da demonstração" })).toBeVisible();

    const login = await page.request.get(`${base}/login?callbackUrl=%2Fcontas`, { maxRedirects: 0 });
    expect(login.status()).toBe(307);
    expect(login.headers()["location"]).toBe("/login/start?callbackUrl=%2Fcontas");

    // Starting the login ends the visit, so giving up on it does not bring the example account back.
    await page.request.get(`${base}/login/start?callbackUrl=%2Fcontas`, { maxRedirects: 0 });
    expect((await context.cookies(base)).find((c) => c.name === sessionName)).toBeUndefined();
  });

  test("a person already signed in who opens /demo is not logged out", async ({ page, context }) => {
    const value = await forgedSession({ sub: "a-real-person", name: "Pessoa", email: "pessoa@example.com", terms: true, accessToken: "x", refreshToken: "y", expiresAt: Math.floor(Date.now() / 1000) + 3600 });
    await context.addCookies([{ name: sessionName, value, url: base }]);

    const response = await page.request.get(`${base}/demo`, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toBe(`${base}/`);
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect((await context.cookies(base)).find((c) => c.name === sessionName)?.value).toBe(value);
  });

  test("a visit that ran out begins a new one by itself", async ({ page, context }) => {
    const value = await forgedSession({ sub: "plannu-demo-visitor", terms: true, demo: true, accessToken: "old", expiresAt: Math.floor(Date.now() / 1000) - 60 });
    await context.addCookies([{ name: sessionName, value, url: base }]);

    await page.goto(`${base}/lancamentos`);
    await expect(page).toHaveURL(`${base}/lancamentos`);
    await expect(page.getByRole("region", { name: "Aviso da demonstração" })).toBeVisible();
    expect((await context.cookies(base)).find((c) => c.name === sessionName)?.value).not.toBe(value);
  });

  test("the API itself refuses a change from the demo, whatever the screen does", async ({ request }) => {
    const harness = JSON.parse(readFileSync(resolve(root, ".e2e", `harness-${process.env.E2E_PORT ?? "5176"}.json`), "utf8")) as { apiUrl: string; tokenUrl: string };
    const issuer = harness.tokenUrl.replace(/\/token$/, "");
    const grant = await request.post(`${issuer}/protocol/openid-connect/token`, { form: { grant_type: "client_credentials", client_id: "plannu-demo", client_secret: "e2e-demo-secret" } });
    const { access_token: token } = (await grant.json()) as { access_token: string };
    const headers = { Authorization: `Bearer ${token}` };

    expect((await request.get(`${harness.apiUrl}/accounts`, { headers })).status()).toBe(200);
    const refused = await request.post(`${harness.apiUrl}/accounts`, { headers, data: { name: "Nova" } });
    expect(refused.status()).toBe(402);
    expect((await refused.json()).code).toBe("demo_read_only");
    expect((await request.get(`${harness.apiUrl}/export/data`, { headers })).status()).toBe(402);

    // The grant is for the demo client only: a wrong secret gets no token.
    const wrong = await request.post(`${issuer}/protocol/openid-connect/token`, { form: { grant_type: "client_credentials", client_id: "plannu-demo", client_secret: "nope" } });
    expect(wrong.status()).toBe(401);
  });
});
