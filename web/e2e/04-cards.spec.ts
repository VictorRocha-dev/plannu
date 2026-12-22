import { expect, test } from "@playwright/test";
import { cents, createAccount, createCard, dialog, openCurrentInvoice, unique } from "./helpers";

test.describe("credit cards", () => {
  test("a card purchase lands on the invoice and paying it debits the account", async ({ page }) => {
    const account = unique("Conta Cartao");
    const card = unique("Cartao");
    await createAccount(page, account, 1000);
    await createCard(page, card, 2000);
    await expect(page.getByText("R$ 2.000,00")).toBeVisible();

    await openCurrentInvoice(page, card);
    await expect(page.getByText("Nenhum lançamento nesta fatura.")).toBeVisible();

    await page.getByRole("button", { name: "Lançamento", exact: true }).click();
    await page.getByRole("menuitem", { name: /Nova despesa/ }).click();
    const form = dialog(page);
    await form.getByPlaceholder("Adicione uma descrição para o lançamento").fill("Compra no cartao");
    await form.getByPlaceholder("0,00").fill(cents(300));
    await form.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(form).toBeHidden();

    await expect(page.getByText("Compra no cartao")).toBeVisible();
    await expect(page.getByText("R$ 300,00").first()).toBeVisible();

    await page.getByRole("button", { name: "Pagar fatura" }).click();
    const pay = dialog(page);
    await expect(pay.getByText("Pagar com a conta")).toBeVisible();
    await expect(pay.getByPlaceholder("0,00")).toHaveValue("300,00");
    // Which account is suggested depends on the others that exist: choose ours explicitly.
    await pay.getByRole("button").nth(1).click();
    await page.getByRole("option", { name: account }).click();
    await pay.getByRole("button", { name: "Pagar", exact: true }).click();
    await expect(pay).toBeHidden();

    await expect(page.getByText("Paga", { exact: true })).toBeVisible();
    await expect(page.getByText("Pagamentos")).toBeVisible();

    // The money left the account that paid it.
    await page.goto("/contas");
    await page.getByRole("link", { name: new RegExp(account) }).click();
    await expect(page.getByText("Saldo atual").locator("xpath=..")).toContainText("R$ 700,00");
    await expect(page.getByText("Pagamento de fatura")).toBeVisible();
  });
});
