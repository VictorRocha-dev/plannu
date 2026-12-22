import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest, type Server } from "node:http";
import { connect, createServer } from "node:net";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The live demo, the whole visit. It is a second app, the same code built for /demo, with no login and no session. Here a small
// gateway puts it on one address with the product, as Caddy does in production (infra/production/caddy/Caddyfile). The product is
// a stub that writes down what reaches it: during a visit nothing may, because there somebody may be signed in to a real account.
// The token comes from the issuer's client_credentials route, like Keycloak's for the client plannu-demo.
// SHOTS_DIR (optional): where the screenshots of the visit are saved.

const root = process.cwd();
const SOURCE = "https://github.com/example/plannu";
const SHOTS = process.env.SHOTS_DIR;
const SESSION = { name: "authjs.session-token", value: "the-session-of-a-real-account" };

let web: ChildProcess | undefined;
let gateway: Server | undefined;
let origin = "";
let demo = "";
let dir = "";
let reachedProduct: string[] = [];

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

const isDemo = (url = "") => /^\/demo(?:[/?]|$)/.test(url);

/** /demo goes to the demo app; the rest is the product, which only answers its name. */
function startGateway(port: number, demoPort: number): Promise<Server> {
  const server = createHttpServer((incoming, answer) => {
    if (!isDemo(incoming.url)) {
      // The browser asks for the icon of the site by itself, and the dev server's tools (absent in production) know no base path.
      if (incoming.url !== "/favicon.ico" && !incoming.url?.startsWith("/__nextjs")) reachedProduct.push(`${incoming.method} ${incoming.url}`);
      answer.setHeader("Content-Type", "text/html; charset=utf-8");
      answer.end(`<title>Produto</title><h1>Produto ${incoming.url}</h1>`);
      return;
    }
    const onward = httpRequest({ host: "localhost", port: demoPort, path: incoming.url, method: incoming.method, headers: incoming.headers }, (response) => {
      answer.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(answer);
    });
    onward.on("error", () => answer.destroy());
    incoming.pipe(onward);
  });
  // The dev server's own socket (hot reload).
  server.on("upgrade", (incoming, socket, head) => {
    const onward = connect(demoPort, "localhost", () => {
      onward.write(`${incoming.method} ${incoming.url} HTTP/1.1\r\n${Object.entries(incoming.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n`);
      onward.write(head);
      onward.pipe(socket).pipe(onward);
    });
    onward.on("error", () => socket.destroy());
    socket.on("error", () => onward.destroy());
  });
  return new Promise((done) => server.listen(port, () => done(server)));
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: resolve(SHOTS, `demo-${name}.png`) });
};
const bar = (page: Page) => page.getByRole("region", { name: "Aviso da demonstração" });

test.describe("a visit to the demo", () => {
  test.describe.configure({ mode: "serial", timeout: 300_000 });

  test.beforeAll(async () => {
    const harness = JSON.parse(readFileSync(resolve(root, ".e2e", `harness-${process.env.E2E_PORT ?? "5176"}.json`), "utf8")) as { apiUrl: string; tokenUrl: string };
    const [port, demoPort] = [await freePort(), await freePort()];
    origin = `http://localhost:${port}`;
    demo = `${origin}/demo`;
    dir = resolve(root, ".e2e", `demo-${demoPort}`);
    mkdirSync(dir, { recursive: true });
    gateway = await startGateway(port, demoPort);
    web = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", String(demoPort)], {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        // No AUTH_SECRET and no client of the login: the demo must work without knowing them.
        AUTH_DISABLED: "",
        AUTH_SECRET: "",
        AUTH_KEYCLOAK_ID: "",
        AUTH_KEYCLOAK_SECRET: "",
        AUTH_URL: origin,
        AUTH_KEYCLOAK_ISSUER: harness.tokenUrl.replace(/\/token$/, ""),
        DEMO_CLIENT_ID: "plannu-demo",
        DEMO_CLIENT_SECRET: "e2e-demo-secret",
        API_URL: harness.apiUrl,
        E2E_TOKEN_URL: "",
        NEXT_PUBLIC_BASE_PATH: "/demo",
        NEXT_PUBLIC_SITE_URL: origin,
        NEXT_PUBLIC_SOURCE_URL: SOURCE,
        NEXT_DIST_DIR: `.e2e/next-demo-${demoPort}`,
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${resolve(root, "e2e/stub-market.cjs").replaceAll("\\", "/")}`.trim(),
      },
    });
    const until = Date.now() + 120_000;
    for (;;) {
      try {
        if ((await fetch(`http://localhost:${demoPort}/demo/robots.txt`, { redirect: "manual" })).status < 500) break;
      } catch {
        /* not up yet */
      }
      if (Date.now() > until || web.exitCode !== null) throw new Error("the demo app did not start");
      await new Promise((r) => setTimeout(r, 500));
    }
  });

  test.afterAll(() => {
    gateway?.closeAllConnections();
    gateway?.close();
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

  test.beforeEach(() => {
    reachedProduct = [];
  });

  test("opens with no login, shows every screen, and never touches the product", async ({ page, context }) => {
    // Somebody signed in to a real account on this same address opens the demo.
    await context.addCookies([{ ...SESSION, url: origin }]);
    const missing: string[] = [];
    page.on("response", (response) => {
      // The stub market has no logos; the screen shows the letters instead.
      if (response.status() === 404 && !response.url().includes("/api/market/logo/")) missing.push(response.url());
    });

    await page.goto(demo);
    await expect(page).toHaveURL(demo);
    expect((await page.request.get(demo)).headers()["content-security-policy"]).toContain("'nonce-");
    await expect(bar(page)).toContainText("Você está na demonstração. Nada é salvo.");
    await expect(bar(page).getByRole("link", { name: /Ver no GitHub/ })).toHaveAttribute("href", SOURCE);

    // The example data is there, and the person is the persona, whoever is signed in to the product.
    await expect(page.getByText("Minhas contas", { exact: true })).toBeVisible();
    await expect(page.locator("aside").getByText("Marina Teixeira")).toBeVisible();
    await expect(page.locator("aside").getByText("Dados de exemplo")).toBeVisible();
    await expect(page.getByText("Conta corrente").first()).toBeVisible();
    await shot(page, "overview-light");

    // What makes no sense here is not in the menu.
    await expect(page.getByRole("link", { name: "Minha conta" })).toHaveCount(0);
    await expect(page.locator("aside").getByRole("link", { name: "Assinatura" })).toHaveCount(0);

    // Through the menu, as a person does: every address stays under /demo.
    const menu = page.getByRole("navigation", { name: "Menu principal" });
    await menu.getByRole("link", { name: "Lançamentos" }).click();
    await expect(page).toHaveURL(new RegExp(`^${demo}/lancamentos`), { timeout: 60_000 });
    await expect(page.getByText("Salário").first()).toBeVisible();
    await shot(page, "transactions");

    for (const path of ["/agenda", "/relatorios", "/orcamento", "/reserva", "/investimentos", "/investimentos/carteira", "/investimentos/buscar", "/contas", "/cartoes", "/categorias", "/tags", "/configuracoes"]) {
      await page.goto(`${demo}${path}`);
      await expect(bar(page), path).toBeVisible();
      await expect(page.getByText("Não foi possível abrir esta página"), path).toHaveCount(0);
      await expect(page.locator("main h1").first(), path).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => [...document.images].filter((image) => image.complete && image.naturalWidth === 0 && image.offsetParent !== null).map((image) => image.src)), `images of ${path}`).toEqual([]);
      await shot(page, path.slice(1).replaceAll("/", "-"));
    }

    // Configurações has neither the account nor the plan, and those pages send back to the start of the demo.
    await expect(page.getByRole("link", { name: "Exportar CSV" })).toHaveCount(0);
    const tabs = page.getByRole("navigation", { name: "Seções das configurações" });
    await expect(tabs.getByRole("link", { name: "Contas" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await expect(tabs.getByRole("link", { name: "Open Finance" })).toHaveCount(0);
    for (const path of ["/assinatura", "/conta", "/open-finance", "/onboarding", "/admin"]) {
      await page.goto(`${demo}${path}`);
      await expect(page, path).toHaveURL(demo);
    }

    expect(reachedProduct, "requests that left the demo").toEqual([]);
    expect(missing.filter((url) => url.startsWith(origin)), "files not found").toEqual([]);
    // The session of the real account is exactly as it was, and the demo added none.
    expect((await context.cookies(origin)).filter((cookie) => cookie.name.includes("authjs"))).toMatchObject([SESSION]);
  });

  test("trying to save opens the invitation, not an error, and nothing is stored", async ({ page }) => {
    const name = `Conta Nova ${Date.now().toString(36).slice(-5)}`;
    await page.goto(`${demo}/contas`);
    await page.getByRole("button", { name: "Nova conta" }).click();
    await page.getByPlaceholder("Insira um nome para identificar esta conta").fill(name);
    await page.getByRole("button", { name: "Criar nova conta" }).click();

    const invitation = page.getByRole("dialog", { name: "Isto é uma demonstração" });
    await expect(invitation).toBeVisible();
    await expect(invitation.getByText("Hospedar no seu servidor")).toBeVisible();
    await expect(invitation.getByRole("link", { name: /Ver no GitHub/ })).toHaveAttribute("href", SOURCE);
    await expect(invitation.getByText("Plannu Cloud")).toBeVisible();
    await shot(page, "invitation");
    await invitation.getByRole("button", { name: "Continuar olhando" }).click();
    await expect(invitation).toHaveCount(0);

    // No error toast, and the name was never stored.
    await expect(page.getByRole("status").filter({ hasText: "Esta é uma demonstração" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto(`${demo}/contas`);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    expect(reachedProduct).toEqual([]);
  });

  test("works on a phone, in the dark, and the bar fits", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(demo);
    await expect(bar(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot(page, "mobile-light");
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await shot(page, "mobile-dark");
  });

  test("Sair da demonstração goes to the site and Criar conta to its login", async ({ page }) => {
    await page.goto(demo);
    await page.locator("aside").getByRole("link", { name: "Sair da demonstração" }).click();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByRole("heading", { name: "Produto /" })).toBeVisible();

    await page.goto(demo);
    await bar(page).getByRole("link", { name: "Criar conta" }).click();
    await expect(page).toHaveURL(`${origin}/login`);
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
