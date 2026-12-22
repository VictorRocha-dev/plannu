import { expect, test, type Page } from "@playwright/test";
import { createAccount, dialog, fixture, unique } from "./helpers";

// Bank statement import (Configurações > Importações). The fixtures are small and made up; their dates are in March 2025,
// so the results are read from the account balance and from the list of imports, not from the current month of Lançamentos.

async function startImport(page: Page, account: string, file: string) {
  await page.goto("/configuracoes");
  await page.getByRole("button", { name: "Importar extrato" }).click();
  const form = dialog(page);
  await form.getByRole("button", { name: "Conta ou cartão" }).click();
  await page.getByRole("option", { name: account }).click();
  await form.locator('input[type="file"]').setInputFiles(fixture(file));
  await form.getByRole("button", { name: "Continuar" }).click();
  return form;
}

/** The account's row in Configurações > Contas, which shows its balance. */
async function accountRow(page: Page, account: string) {
  await page.goto("/contas");
  return page.getByRole("link", { name: new RegExp(account) });
}

test.describe("bank statement import", () => {
  test("an OFX is previewed, imported into the account, listed in Importações and undone", async ({ page }) => {
    const account = unique("Conta OFX");
    await createAccount(page, account, 0);

    const form = await startImport(page, account, "statement.ofx");
    await expect(form.getByText("2 novos · 0 já existem")).toBeVisible();
    await expect(form.getByText("Selecionados: entradas R$ 1.500,00 · saídas R$ 50,25")).toBeVisible();
    await expect(form.getByRole("checkbox", { name: "Importar MERCADO FICTICIO" })).toBeChecked();
    await form.getByRole("button", { name: "Importar 2 lançamentos" }).click();
    await form.getByRole("button", { name: "Concluir" }).or(form.getByRole("button", { name: "Pronto" })).click();
    await expect(form).toBeHidden();

    await expect(page.getByText("statement.ofx")).toBeVisible();
    const batch = page.getByRole("listitem").filter({ hasText: "statement.ofx" });
    await expect(batch).toContainText(account);
    await expect(batch).toContainText("2 lançamentos de 10/03/2025 a 11/03/2025");
    await expect(batch).toContainText("Entradas R$ 1.500,00");

    await expect(await accountRow(page, account)).toContainText(/Saldo\s*R\$ 1\.449,75/);

    // The same file again: everything is recognised as already there, and nothing can be imported.
    const again = await startImport(page, account, "statement.ofx");
    await expect(again.getByText("0 novos · 2 já existem")).toBeVisible();
    await expect(again.getByRole("button", { name: /^Importar/ })).toBeDisabled();
    await again.getByRole("button", { name: "Fechar" }).click();

    await page.goto("/configuracoes");
    await page.getByRole("listitem").filter({ hasText: "statement.ofx" }).getByRole("button", { name: "Desfazer" }).click();
    await page.getByRole("alertdialog", { name: "Desfazer esta importação?" }).getByRole("button", { name: "Desfazer importação" }).click();
    await expect(page.getByText("Importação desfeita.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "statement.ofx" })).toHaveCount(0);
    await expect(await accountRow(page, account)).toContainText(/Saldo\s*R\$ 0,00/);
  });

  // Characterisation: the screen does not refuse a text that is not a statement; any .txt is read as a CSV, so the person lands
  // in the column mapping and cannot go on until a value column is chosen.
  test("a text that is not a statement lands in the column mapping and cannot continue", async ({ page }) => {
    const account = unique("Conta Invalida");
    await createAccount(page, account, 0);
    const form = await startImport(page, account, "not-a-statement.txt");
    await expect(form.getByText("Passo 2 de 3 · Colunas")).toBeVisible();
    await expect(form.getByRole("button", { name: "Coluna do valor" })).toContainText("Escolha a coluna");
    await expect(form.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await form.getByRole("button", { name: "Voltar" }).click();
    await expect(form.getByText(/Passo 1 de \d · Arquivo/)).toBeVisible();
  });

  test("a CSV goes through the column mapping and imports with the chosen columns", async ({ page }) => {
    const account = unique("Conta CSV");
    await createAccount(page, account, 0);
    const form = await startImport(page, account, "statement.csv");
    await expect(form.getByRole("region", { name: "Prévia das colunas" })).toBeVisible();
    await form.getByRole("button", { name: "Continuar" }).click();
    await expect(form.getByText("2 novos · 0 já existem")).toBeVisible();
    await form.getByRole("button", { name: "Importar 2 lançamentos" }).click();
    await form.getByRole("button", { name: "Concluir" }).or(form.getByRole("button", { name: "Pronto" })).click();
    await expect(form).toBeHidden();
    await expect(await accountRow(page, account)).toContainText(/Saldo\s*R\$ 81,10/);
  });
});
