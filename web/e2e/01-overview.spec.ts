import { expect, test } from "@playwright/test";
import { createAccount, unique } from "./helpers";

test.describe("overview (Visão geral)", () => {
  test("loads with its main cards", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Minhas contas", { exact: true })).toBeVisible();
    await expect(page.getByText("Meus cartões", { exact: true })).toBeVisible();
    await expect(page.getByText("Despesas a pagar", { exact: true })).toBeVisible();
    await expect(page.getByText("Receitas a receber", { exact: true })).toBeVisible();
    await expect(page.getByText("Receita mensal")).toBeVisible();
    await expect(page.getByText("Despesa mensal")).toBeVisible();
    await expect(page.getByRole("link", { name: "Lançamentos" }).first()).toBeVisible();
  });

  test("an account created elsewhere shows up in Minhas contas", async ({ page }) => {
    const name = unique("Conta Home");
    await createAccount(page, name, 321);
    await page.goto("/");
    const card = page.getByText("Minhas contas", { exact: true }).locator("xpath=ancestor::section[1] | ancestor::*[contains(., 'Saldo geral')][1]").first();
    await expect(card).toContainText(name);
    await expect(card).toContainText("R$ 321,00");
  });
});
