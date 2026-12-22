import { expect, test } from "@playwright/test";
import { addTransaction, createAccount, createCategory, unique } from "./helpers";

test.describe("reports (Relatórios)", () => {
  test("the category report lists the expense that was just created", async ({ page }) => {
    const account = unique("Conta Rel");
    const category = unique("Categoria Rel");
    await createAccount(page, account, 1000);
    await createCategory(page, "Despesas", category);
    await page.goto("/lancamentos");
    await addTransaction(page, { kind: "expense", description: "Gasto do relatorio", amount: 80, account, category });

    await page.goto("/relatorios");
    await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible();
    const row = page.getByRole("button", { name: new RegExp(`^${category}`) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("80,00");
  });

  test("every report tab renders", async ({ page }) => {
    await page.goto("/relatorios");
    for (const [tab, href] of [
      ["Entradas x Saídas", "?aba=fluxo"],
      ["Compromissos", "?aba=compromissos"],
      ["Comparar meses", "?aba=comparar"],
      ["Contas", "?aba=contas"],
      ["Tags", "?aba=tags"],
    ] as const) {
      await page.getByRole("link", { name: tab, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(href.replace("?", "\\?")));
      await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible();
      await expect(page.getByText("Algo deu errado")).toHaveCount(0);
    }
  });
});
