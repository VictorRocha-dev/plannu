import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { cents, dialog } from "./helpers";

// The first-use guide, end to end, as a brand new account: the harness gives the local user a finished guide (so the other
// specs see their screens), and this file puts it back to "not started" for itself and leaves the user as it found it.
// Set ONB_SHOTS to a folder to also save a screenshot of every step.

const PORT = process.env.E2E_PORT ?? "5176";
const harness = JSON.parse(readFileSync(resolve(process.cwd(), ".e2e", `harness-${PORT}.json`), "utf8")) as { apiUrl: string; tokenUrl: string };
const SHOTS = process.env.ONB_SHOTS;

type Row = { id: string; name: string; systemKey?: string | null };

async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const { access_token } = (await (await fetch(harness.tokenUrl)).json()) as { access_token: string };
  const response = await fetch(`${harness.apiUrl}${path}`, { method, headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const setState = (status: "PENDING" | "DISMISSED" | "DONE") => api("PUT", "/preferences/onboarding", { status });

/** Leaves the user without data, as a new account is. */
async function wipe() {
  for (const card of await api<Row[]>("GET", "/cards")) await api("PATCH", `/cards/${card.id}`, { archived: true });
  for (const account of await api<Row[]>("GET", "/accounts")) {
    // An opening balance is a lançamento of the account: it goes first, so nothing is left for the specs after this one.
    const { items } = await api<{ items: Row[] }>("GET", `/transactions?accountIds=${account.id}&start=2000-01-01&end=2100-12-31`);
    for (const item of items) await api("DELETE", `/transactions/${item.id}`);
    await api("DELETE", `/accounts/${account.id}`);
  }
  for (const category of await api<Row[]>("GET", "/categories")) if (!category.systemKey) await api("DELETE", `/categories/${category.id}`);
  for (const tag of await api<Row[]>("GET", "/tags")) await api("DELETE", `/tags/${tag.id}`);
}

const names = async (path: string) => (await api<Row[]>("GET", path)).filter((r) => !r.systemKey).map((r) => r.name);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: resolve(SHOTS, `onb2-${name}.png`) });
}

const next = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).click();

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async () => {
  await wipe();
  await setState("PENDING");
});

test.afterAll(async () => {
  await wipe();
  await setState("DONE");
});

test("a new account is taken to the guide, and one with data is not", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Vamos deixar tudo no seu jeito" })).toBeVisible();
  // A page of its own: no app menu to click by accident.
  await expect(page.getByRole("link", { name: "Lançamentos" })).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  // The old address still works.
  await page.goto("/comecar");
  await expect(page).toHaveURL(/\/onboarding$/);
  await shot(page, "01-welcome");

  await api("POST", "/accounts", { name: "Conta que já existia", kind: "CHECKING", includeInTotal: true });
  await page.goto("/");
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByText("Continuar a configuração")).toHaveCount(0);
});

test("completing every step saves once, even when going back", async ({ page }) => {
  await page.goto("/onboarding");
  await next(page, "Vamos começar");

  // Accounts: two quick picks, a balance and the wallet.
  await expect(page.getByRole("heading", { name: "Onde está o seu dinheiro?" })).toBeVisible();
  await page.getByRole("button", { name: /Nubank/, pressed: false }).click();
  await page.getByRole("button", { name: "Dinheiro na carteira" }).click();
  await page.getByLabel("Saldo hoje").first().fill(cents(1500));
  await shot(page, "02-accounts");
  await next(page, "Continuar");

  // Cards, then back to the accounts and forward again: nothing is created twice.
  await expect(page.getByRole("heading", { name: "Você usa cartão de crédito?" })).toBeVisible();
  await expect.poll(() => names("/accounts")).toEqual(expect.arrayContaining(["Nubank", "Carteira"]));
  await next(page, "Voltar");
  await next(page, "Continuar");
  await expect(page.getByRole("heading", { name: "Você usa cartão de crédito?" })).toBeVisible();
  expect(await names("/accounts")).toHaveLength(2);

  await page.getByRole("list", { name: "Emissores mais usados" }).getByRole("button", { name: /Nubank/ }).click();
  await page.getByLabel("Limite").fill(cents(3000));
  await page.getByRole("button", { name: /Fecha dia/ }).click();
  await page.getByRole("option", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: /Vence dia/ }).click();
  await page.getByRole("option", { name: "12", exact: true }).click();
  await shot(page, "03-cards");
  await next(page, "Continuar");

  // Income first, as suggested; then expenses: untick one, edit one in the dialog of Categorias, create one.
  await expect(page.getByRole("heading", { name: "Como você quer separar suas receitas?" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Usar Salário" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Usar Mercado" })).toHaveCount(0);
  await shot(page, "04-income");
  await next(page, "Continuar");

  await expect(page.getByRole("heading", { name: "Como você quer separar seus gastos?" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Usar Pets" }).uncheck();
  await page.getByRole("button", { name: "Editar Mercado" }).click();
  await expect(dialog(page).getByText("Editar categoria")).toBeVisible();
  await dialog(page).getByPlaceholder("Ex.: Mercado").fill("Supermercado");
  await dialog(page).getByRole("button", { name: "Cor #ec4899" }).click();
  await dialog(page).getByRole("button", { name: "Café" }).click();
  await dialog(page).getByRole("button", { name: "Salvar" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("button", { name: "Criar outro gasto" }).click();
  await expect(dialog(page).getByText("Nova categoria de despesa")).toBeVisible();
  await dialog(page).getByPlaceholder("Ex.: Mercado").fill("Dízimo");
  await dialog(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("checkbox", { name: "Usar Dízimo" })).toBeChecked();
  await shot(page, "05-expenses");
  await next(page, "Continuar");

  // Tags.
  await expect(page.getByRole("heading", { name: "Quer criar algumas tags?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Viagem", pressed: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Viagem" }).click();
  await page.getByLabel("Nova tag").fill("Faculdade");
  await page.getByRole("button", { name: "Adicionar" }).click();
  await shot(page, "06-tags");
  await next(page, "Concluir");

  await expect(page.getByRole("heading", { name: "Tudo pronto por aqui" })).toBeVisible();
  await expect(page.getByText("Você deixou pronto: 2 contas, 1 cartão")).toBeVisible();
  await shot(page, "07-done");

  expect(await names("/accounts")).toEqual(expect.arrayContaining(["Nubank", "Carteira"]));
  expect(await api<Row[]>("GET", "/cards")).toHaveLength(1);
  const categories = await names("/categories");
  expect(categories).toEqual(expect.arrayContaining(["Supermercado", "Dízimo", "Moradia", "Salário"]));
  expect((await api<{ name: string; icon: string; color: string }[]>("GET", "/categories")).find((c) => c.name === "Supermercado")).toMatchObject({ icon: "coffee", color: "ec4899" });
  expect(categories).not.toContain("Pets");
  expect(categories).not.toContain("Mercado");
  expect(await names("/tags")).toEqual(expect.arrayContaining(["Viagem", "Faculdade"]));
  expect(await api("GET", "/preferences/onboarding")).toEqual({ status: "DONE" });

  await next(page, "Ir para o início");
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByText("Continuar a configuração")).toHaveCount(0);
});

test("the name of an account follows its institution until the person types one", async ({ page }) => {
  await page.goto("/onboarding");
  await next(page, "Vamos começar");
  await page.getByRole("button", { name: /Itaú/, pressed: false }).click();
  await expect(page.getByLabel("Nome da conta")).toHaveValue("Itaú");
  const change = async (bank: string) => {
    await page.getByRole("button", { name: "Trocar ícone" }).click();
    await dialog(page).getByLabel("Pesquisar instituição").fill(bank);
    await dialog(page).getByRole("button", { name: new RegExp(bank) }).first().click();
    await dialog(page).getByRole("button", { name: "Selecionar ícone" }).click();
  };
  await change("Caixa");
  await expect(page.getByLabel("Nome da conta")).toHaveValue("Caixa");
  // A second account, started blank, takes its name from the icon chosen for it.
  await page.getByRole("button", { name: "Adicionar outra conta" }).click();
  await page.getByRole("button", { name: "Selecione um ícone" }).click();
  await dialog(page).getByLabel("Pesquisar instituição").fill("Banco do Brasil");
  await dialog(page).getByRole("button", { name: /Banco do Brasil/ }).first().click();
  await dialog(page).getByRole("button", { name: "Selecionar ícone" }).click();
  await expect(page.getByLabel("Nome da conta").nth(1)).toHaveValue("Banco do Brasil");
  await page.getByLabel("Nome da conta").nth(1).fill("Conta do trabalho");
  await page.getByRole("button", { name: "Trocar ícone" }).nth(1).click();
  await dialog(page).getByLabel("Pesquisar instituição").fill("Bradesco");
  await dialog(page).getByRole("button", { name: /Bradesco/ }).first().click();
  await dialog(page).getByRole("button", { name: "Selecionar ícone" }).click();
  await expect(page.getByLabel("Nome da conta").nth(1)).toHaveValue("Conta do trabalho");
});

test("skipping every step creates nothing and still ends warmly", async ({ page }) => {
  await page.goto("/onboarding");
  await next(page, "Vamos começar");
  for (let i = 0; i < 5; i++) await next(page, "Fazer depois");
  await expect(page.getByRole("heading", { name: "Tudo pronto por aqui" })).toBeVisible();
  await expect(page.getByText("Tudo bem, você pode fazer isso quando quiser.")).toBeVisible();
  expect(await names("/accounts")).toEqual([]);
  expect(await names("/categories")).toEqual([]);
  expect(await api("GET", "/preferences/onboarding")).toEqual({ status: "DONE" });
});

test("leaving keeps what was made and the home leads back to it", async ({ page }) => {
  await page.goto("/onboarding");
  await next(page, "Vamos começar");
  await page.getByRole("button", { name: /Itaú/, pressed: false }).click();
  await next(page, "Continuar");
  await expect(page.getByRole("heading", { name: "Você usa cartão de crédito?" })).toBeVisible();
  await next(page, "Sair");

  await expect(page).toHaveURL(/localhost:\d+\/$/);
  expect(await api("GET", "/preferences/onboarding")).toEqual({ status: "DISMISSED" });
  await page.getByRole("link", { name: "Continuar a configuração" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByText("Que bom ver você de novo")).toBeVisible();
  await next(page, "Vamos começar");
  await expect(page.getByRole("button", { name: /Itaú/, pressed: true })).toBeVisible();
  await expect(page.getByLabel("Nome da conta")).toHaveValue("Itaú");
  await next(page, "Continuar");
  await expect(page.getByRole("heading", { name: "Você usa cartão de crédito?" })).toBeVisible();
  expect(await names("/accounts")).toEqual(["Itaú"]);
});

test("dark theme and a phone keep the guide usable", async ({ page }) => {
  await page.goto("/onboarding");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await shot(page, "08-welcome-dark");
  await next(page, "Vamos começar");
  await shot(page, "09-accounts-dark");
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.setViewportSize({ width: 375, height: 760 });
  await shot(page, "10-accounts-375");
  await next(page, "Fazer depois");
  await expect(page.getByRole("heading", { name: "Você usa cartão de crédito?" })).toBeVisible();
  await shot(page, "11-cards-375");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
