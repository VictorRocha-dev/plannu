import { resolve } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";

/** Amount fields are masked: digits are cents, so 1234.5 types "123450" and shows "1.234,50". */
export const cents = (reais: number) => String(Math.round(reais * 100));

/** Unique per run, so names never collide with data created by another spec file or an earlier attempt. */
export const unique = (label: string) => `${label} ${Date.now().toString(36).slice(-5)}`;

export const dialog = (page: Page): Locator => page.getByRole("dialog");

/** Picks an option of a searchable combobox field (accounts, categories) by typing and choosing the match. */
async function pickOption(page: Page, placeholder: string, option: string | RegExp) {
  const field = dialog(page).getByPlaceholder(placeholder);
  await field.click();
  await page.getByRole("option", { name: option }).first().click();
}

export async function createAccount(page: Page, name: string, balance = 0) {
  await page.goto("/contas");
  await page.getByRole("button", { name: "Nova conta" }).click();
  await page.getByPlaceholder("Insira um nome para identificar esta conta").fill(name);
  if (balance) await page.getByPlaceholder("0,00").fill(cents(balance));
  await page.getByRole("button", { name: "Criar nova conta" }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

export async function createCategory(page: Page, kind: "Despesas" | "Receitas", name: string) {
  const title = kind === "Despesas" ? "Nova categoria de despesa" : "Nova categoria de receita";
  await page.goto(kind === "Receitas" ? "/categorias?tipo=receitas" : "/categorias");
  await expect(page.getByRole("radio", { name: kind })).toBeChecked();
  await page.getByRole("button", { name: "Nova categoria" }).click();
  await expect(page.getByText(title)).toBeVisible();
  await page.getByPlaceholder("Ex.: Mercado").fill(name);
  await dialog(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

export async function createTag(page: Page, name: string) {
  await page.goto("/tags");
  await page.getByRole("button", { name: "Nova tag" }).click();
  await page.getByPlaceholder("Ex.: viagem").fill(name);
  await dialog(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

export type TransactionKind = "expense" | "income";

/** From /lancamentos: "+ Lançamento" > "Nova despesa" / "Nova receita", fills the form and saves. */
export async function addTransaction(
  page: Page,
  tx: { kind: TransactionKind; description: string; amount: number; account?: string; category?: string; tag?: string },
) {
  await page.getByRole("button", { name: "Lançamento", exact: true }).click();
  await page.getByRole("menuitem", { name: tx.kind === "expense" ? /Nova despesa/ : /Nova receita/ }).click();
  const form = dialog(page);
  await expect(form.getByText("Novo lançamento")).toBeVisible();
  await form.getByPlaceholder("Adicione uma descrição para o lançamento").fill(tx.description);
  await form.getByPlaceholder("0,00").fill(cents(tx.amount));
  if (tx.account) await pickOption(page, "Buscar conta", tx.account);
  if (tx.category) await pickOption(page, "Buscar categoria", tx.category);
  if (tx.tag) {
    await form.getByRole("button", { name: "Tags" }).click();
    await form.getByPlaceholder("Pesquisar tags").click();
    await page.getByRole("option", { name: tx.tag }).click();
    await form.getByText("Tags", { exact: true }).first().click();
  }
  await form.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(form).toBeHidden();
}

/** Narrows /lancamentos to one account so totals do not depend on data created by other specs. */
export async function filterByOrigin(page: Page, account: string) {
  await page.getByRole("button", { name: "Origem" }).click();
  await dialog(page).getByRole("option", { name: account }).click();
  await page.keyboard.press("Escape");
}

export const totalOf = (page: Page) => page.getByText("Total", { exact: true }).locator("xpath=..");

export async function createCard(page: Page, name: string, limit: number) {
  await page.goto("/cartoes");
  await page.getByRole("button", { name: "Adicionar cartão" }).click();
  await page.getByPlaceholder("Insira um nome para identificar este cartão").fill(name);
  await page.getByPlaceholder("0,00").fill(cents(limit));
  await dialog(page).getByRole("button", { name: "Criar novo cartão" }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
}

/** Opens the current invoice of a card, from its detail page. */
export async function openCurrentInvoice(page: Page, cardName: string) {
  await page.goto("/cartoes");
  await page.getByRole("link", { name: new RegExp(cardName) }).click();
  await page.getByRole("link", { name: "Ver fatura" }).click();
  await expect(page).toHaveURL(/fatura=/);
}

/** Absolute path of a file of e2e/fixtures, to hand to an upload field. */
export const fixture = (name: string) => resolve(__dirname, "fixtures", name);
