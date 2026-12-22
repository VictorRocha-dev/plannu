import { expect, test } from "@playwright/test";
import { addTransaction, createAccount, createCategory, createTag, filterByOrigin, totalOf, unique } from "./helpers";

test.describe("transactions (Lançamentos)", () => {
  test("an expense and an income show up in the list with the right totals", async ({ page }) => {
    const account = unique("Conta Lanc");
    const expenseCategory = unique("Mercado");
    const incomeCategory = unique("Freela");
    const tag = unique("casa");
    await createAccount(page, account, 100);
    await createCategory(page, "Despesas", expenseCategory);
    await createCategory(page, "Receitas", incomeCategory);
    await createTag(page, tag);

    await page.goto("/lancamentos");
    await addTransaction(page, { kind: "expense", description: "Compra no mercado", amount: 25.5, account, category: expenseCategory, tag });
    await addTransaction(page, { kind: "income", description: "Pagamento freela", amount: 200, account, category: incomeCategory });

    await filterByOrigin(page, account);
    const expense = page.getByText("Compra no mercado").locator("xpath=ancestor::*[contains(., '-25,50')][1]");
    await expect(expense).toContainText(account);
    await expect(expense).toContainText("-25,50");
    await expect(page.getByText("Pagamento freela").locator("xpath=ancestor::*[contains(., '+200,00')][1]")).toBeVisible();
    // 100,00 opening balance - 25,50 + 200,00
    await expect(totalOf(page)).toContainText("274,50");
  });

  test("an expense can be removed and the total goes back", async ({ page }) => {
    const account = unique("Conta Del");
    await createAccount(page, account, 50);
    await page.goto("/lancamentos");
    await addTransaction(page, { kind: "expense", description: "Gasto para apagar", amount: 10, account });
    await filterByOrigin(page, account);
    await expect(totalOf(page)).toContainText("40,00");
    await page.getByText("Gasto para apagar").click();
    await page.getByRole("button", { name: "Excluir lançamento" }).click();
    await page.getByRole("alertdialog", { name: "Excluir lançamento?" }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByText("Gasto para apagar")).toHaveCount(0);
    await expect(totalOf(page)).toContainText("50,00");
  });
});
