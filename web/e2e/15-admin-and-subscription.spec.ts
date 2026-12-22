import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The owner's panel (/admin) and the subscription screens, with the three kinds of person the harness can be:
// the normal user (a courtesy account), the admin (the same plus the realm role plannu-admin in the token) and an account
// that never paid. The harness picks who the app runs as with the cookie plannu-e2e-user (see session-token.ts).

const PORT = process.env.E2E_PORT ?? "5176";
const harness = JSON.parse(readFileSync(resolve(process.cwd(), ".e2e", `harness-${PORT}.json`), "utf8")) as { apiUrl: string; tokenUrl: string };

const as = async (page: Page, user?: "admin" | "unpaid") => {
  await page.context().clearCookies();
  if (user) await page.context().addCookies([{ name: "plannu-e2e-user", value: user, url: `http://localhost:${PORT}` }]);
};

test.describe("administração: quem pode entrar", () => {
  test("a normal user has no menu item, and /admin is a page that does not exist", async ({ page }) => {
    await as(page);
    await page.goto("/lancamentos");
    await expect(page.getByRole("link", { name: "Administração" })).toHaveCount(0);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Não encontramos esta página" })).toBeVisible();
    await expect(page.getByText("Assinaturas", { exact: true })).toHaveCount(0);
  });

  test("the server numbers are refused to a normal user too, by the API", async ({ page }) => {
    await as(page);
    const response = await page.request.get("/api/admin/server");
    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain("uptimeSeconds");
  });

  test("the admin sees the menu item and the panel", async ({ page }) => {
    await as(page, "admin");
    await page.goto("/lancamentos");
    await expect(page.getByRole("link", { name: "Administração" }).first()).toBeVisible();
    await page.getByRole("link", { name: "Administração" }).first().click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Administração" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Assinaturas" })).toHaveAttribute("aria-current", "page");
  });
});

test.describe("administração: as seções", () => {
  test.beforeEach(async ({ page }) => as(page, "admin"));

  test("Assinaturas: the counts, the expected revenue and the new accounts", async ({ page }) => {
    await page.goto("/admin");
    const panel = page.getByRole("region", { name: "Assinaturas", exact: true });
    for (const label of ["Sem assinatura", "Ativas", "Atrasadas", "Canceladas", "Cortesia"]) await expect(panel.getByText(label, { exact: true })).toBeVisible();
    await expect(panel.getByText("Receita mensal prevista")).toBeVisible();
    await expect(panel.getByText("Vencem em 7 dias")).toBeVisible();
    await expect(page.getByText(/teste/i)).toHaveCount(0);
    // The harness has at least the two courtesy accounts, both new today: the chart is there, with a table for screen readers.
    await expect(page.getByRole("group", { name: /Gráfico de novas contas por dia/ })).toBeVisible();
    await expect(page.getByRole("table", { name: "Novas contas por dia, nos últimos 30 dias" })).toHaveCount(1);
  });

  test("Pessoas: search, sort and pages live in the URL, and no money shows", async ({ page }) => {
    await page.goto("/admin?secao=pessoas");
    const table = page.getByRole("table").first();
    await expect(table.getByRole("row", { name: /admin@plannu\.test/ })).toBeVisible();
    await expect(table.getByRole("row", { name: /e2e@plannu\.test/ })).toBeVisible();
    for (const header of ["Nome", "E-mail", "Ordenar por plano", "Vencimento", "Cadastro", "Último acesso", "Lançamentos", "Anexos"]) await expect(table.getByRole("columnheader", { name: new RegExp(header) })).toBeVisible();

    await table.getByRole("link", { name: "Nome" }).click();
    await expect(page).toHaveURL(/ordenar=nome&sentido=asc/);
    await expect(table.getByRole("columnheader", { name: "Nome" })).toHaveAttribute("aria-sort", "ascending");
    await table.getByRole("link", { name: "Nome" }).click();
    await expect(page).toHaveURL(/sentido=desc/);

    await page.getByRole("searchbox", { name: "Buscar por nome ou e-mail" }).fill("admin@");
    await expect(page).toHaveURL(/q=admin%40/);
    await expect(page.getByRole("table").first().getByRole("row", { name: /e2e@plannu\.test/ })).toHaveCount(0);
    await expect(page.getByRole("table").first().getByRole("row", { name: /admin@plannu\.test/ })).toBeVisible();

    // A link made by hand keeps the state, and a search with no result says so and offers the way back.
    await page.goto("/admin?secao=pessoas&q=ninguem-com-este-nome");
    await expect(page.getByText("Ninguém encontrado para “ninguem-com-este-nome”")).toBeVisible();
    await page.getByRole("button", { name: "Limpar busca" }).last().click();
    await expect(page).not.toHaveURL(/q=/);
    // Only counts and dates: never the balances, descriptions or files of anyone.
    await expect(page.getByText(/saldo|R\$/i)).toHaveCount(0);
  });

  test("Pessoas: a page beyond the last is empty, not an error", async ({ page }) => {
    await page.goto("/admin?secao=pessoas&pagina=999");
    await expect(page.getByText("Ainda não há pessoas")).toBeVisible();
  });

  test("Servidor: the readings, the refresh and the note about the infrastructure phase", async ({ page }) => {
    await page.goto("/admin?secao=servidor");
    for (const title of ["Processador", "Memória", "Disco", "Conexões com o banco", "Banco de dados", "Requisições"]) await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Tempo médio")).toBeVisible();
    await expect(page.getByText("p95", { exact: true })).toBeVisible();
    await expect(page.getByText("Versão da API")).toBeVisible();
    await expect(page.getByText("O histórico e o custo da nuvem chegam com a fase de infraestrutura.")).toBeVisible();
    const before = await page.getByText(/Atualizado às/).textContent();
    await page.waitForTimeout(1100);
    await page.getByRole("button", { name: "Atualizar agora" }).click();
    await expect(page.getByText(/Atualizado às/)).not.toHaveText(before ?? "");
  });

  test("Servidor: if a refresh fails, the last numbers stay with a notice", async ({ page }) => {
    await page.goto("/admin?secao=servidor");
    await page.route("**/api/admin/server", (route) => route.fulfill({ status: 503, json: { error: "x" } }));
    await page.getByRole("button", { name: "Atualizar agora" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("Não foi possível atualizar agora");
    await expect(page.getByRole("heading", { name: "Processador" })).toBeVisible();
  });

  test("on a phone the table is a list and the sections are reachable", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/admin?secao=pessoas");
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.locator("ul").getByText("admin@plannu.test").first()).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Ordenar por" }).or(page.getByRole("button", { name: /Ordenar por/ })).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("assinatura", () => {
  test("is a tab of Configurações, not a menu item, and the old link still works", async ({ page }) => {
    await as(page);
    await page.goto("/contas");
    await expect(page.getByRole("link", { name: "Assinatura" })).toBeVisible();
    await expect(page.locator("aside").getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await page.getByRole("link", { name: "Assinatura" }).click();
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    await expect(page.getByText("Cortesia", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/teste grátis/i)).toHaveCount(0);
  });

  test("a courtesy account is never sent to the subscription page and has no trial banner", async ({ page }) => {
    await as(page);
    await page.goto("/lancamentos");
    await expect(page).toHaveURL(/\/lancamentos/);
    await expect(page.getByRole("status").filter({ hasText: /teste|vencida/i })).toHaveCount(0);
  });

  test("an account that never paid sees only its subscription page, with no app menu", async ({ page }) => {
        await as(page, "unpaid");
    await page.goto("/lancamentos");
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Falta só assinar para começar" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Gerar Pix" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Hospedar por conta própria" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
    await expect(page.getByText("R$ 19,90")).toBeVisible();
    // Reading its own data is not allowed to be a way around it: the home goes back to the same page.
    await page.goto("/");
    await expect(page).toHaveURL(/\/assinatura$/);
    // Nothing was bought, so the "payment confirmed" page has nothing to wait for either.
    await page.goto("/assinatura/sucesso");
    await expect(page).toHaveURL(/\/assinatura$/);
    // The public pages and its own account stay open.
    await page.goto("/precos");
    await expect(page).not.toHaveURL(/\/assinatura$/);
  });

  test("an account that never paid cannot write: the API answers 402 and the screens say why", async () => {
    const { access_token } = (await (await fetch(`${harness.tokenUrl}?user=unpaid`)).json()) as { access_token: string };
    const response = await fetch(`${harness.apiUrl}/accounts`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Conta" }) });
    expect(response.status).toBe(402);
    expect(((await response.json()) as { code?: string }).code).toBe("subscription_required");
  });
});
