import { expect, test } from "@playwright/test";
import { createAccount, createCategory, createTag, unique } from "./helpers";

test.describe("registers: accounts, categories and tags", () => {
  test("creates an account with an opening balance", async ({ page }) => {
    const name = unique("Conta Corrente");
    await createAccount(page, name, 1500);
    const row = page.getByText(name, { exact: true }).locator("xpath=ancestor::*[contains(., 'Saldo')][1]");
    await expect(row).toContainText("R$ 1.500,00");
    await expect(page.getByText("Nenhuma conta ativa.")).toHaveCount(0);
  });

  test("creates an expense category and an income category", async ({ page }) => {
    const expense = unique("Mercado");
    const income = unique("Salario");
    await createCategory(page, "Despesas", expense);
    await createCategory(page, "Receitas", income);
    await page.goto("/categorias");
    await expect(page.getByText(expense, { exact: true })).toBeVisible();
    await page.goto("/categorias?tipo=receitas");
    await expect(page.getByText(income, { exact: true })).toBeVisible();
  });

  test("creates a tag", async ({ page }) => {
    const name = unique("viagem");
    await createTag(page, name);
    await page.reload();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await expect(page.getByText("Nenhuma tag criada.")).toHaveCount(0);
  });
});
