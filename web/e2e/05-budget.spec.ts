import { expect, test } from "@playwright/test";
import { cents } from "./helpers";

test.describe("budget (Orçamento)", () => {
  test("the four-step wizard creates a budget split into parts", async ({ page }) => {
    await page.goto("/orcamento");
    await expect(page.getByText("O que é o orçamento")).toBeVisible();
    await page.getByRole("button", { name: "Vamos começar" }).click();

    await expect(page.getByText("Quanto você quer organizar por mês?")).toBeVisible();
    await page.getByPlaceholder("0,00").fill(cents(5000));
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Como você quer dividir?")).toBeVisible();
    for (const part of ["Contas fixas", "Dia a dia", "Lazer", "Guardar"]) await expect(page.getByText(part, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Quanto vai para cada parte?")).toBeVisible();
    await expect(page.getByText("Falta distribuir R$ 5.000")).toBeVisible();
    await page.getByLabel("Valor para Contas fixas").fill(cents(2000));
    await page.getByLabel("Valor para Dia a dia").fill(cents(1500));
    await page.getByLabel("Valor para Lazer").fill(cents(500));
    await page.getByLabel("Valor para Guardar").fill(cents(500));
    await page.getByRole("button", { name: "Criar meu orçamento" }).click();

    await expect(page.getByText("Seu orçamento está pronto")).toBeVisible();
    await page.getByRole("button", { name: "Ver meu orçamento" }).click();

    await expect(page.getByText("Resta no orçamento")).toBeVisible();
    await expect(page.getByText("R$4.500,00")).toBeVisible();
    await expect(page.getByText("R$ 0 usados de R$ 5.000, com R$ 500 para guardar")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Contas fixas: R\$ 2\.000 livres/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Dia a dia: R\$ 1\.500 livres/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Lazer: R\$ 500 livres/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Livre: R\$ 500 livres/ })).toBeVisible();

    // Still there after a reload: it is saved, not just on screen.
    await page.reload();
    await expect(page.getByText("Resta no orçamento")).toBeVisible();
  });

  test("the parts can be given in percentage of the total", async ({ page }) => {
    await page.goto("/orcamento");
    await page.getByRole("button", { name: "Editar orçamento" }).click();
    await page.getByRole("button", { name: /Valores/ }).click();
    await page.getByText("Em porcentagem").click();
    await expect(page.getByLabel("Porcentagem para Contas fixas")).toHaveValue("40");
    await page.getByLabel("Porcentagem para Lazer").fill("12,5");
    await expect(page.getByText("R$ 625")).toBeVisible();
    await expect(page.getByText("Falta distribuir 7,5% (R$ 375)")).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("link", { name: /^Lazer: R\$ 625 livres/ })).toBeVisible();
  });

  test("a part has its own button to add an expense to it", async ({ page }) => {
    await page.goto("/orcamento");
    await page.getByRole("button", { name: "Lançar em Lazer" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("combobox", { name: "Orçamento" })).toHaveValue("Lazer");
    await dialog.getByLabel("Descrição").fill("Cinema");
    await dialog.getByPlaceholder("0,00").fill(cents(25));
    await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Lazer: R\$ 600 livres/ })).toBeVisible();

    // Another month has no button: the new lançamento is dated today.
    await page.getByRole("link", { name: "Lazer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Lançar", exact: true })).toBeVisible();
    await expect(page.getByText("Cinema")).toBeVisible();
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(page.getByText("Nada por aqui neste mês")).toBeVisible();
    await expect(page.getByRole("button", { name: "Lançar", exact: true })).toHaveCount(0);
  });

  test("an expense not paid yet is committed, not used, until it is paid", async ({ page }) => {
    await page.goto("/orcamento");
    await page.getByRole("button", { name: "Lançar em Lazer" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Descrição").fill("Show");
    await dialog.getByPlaceholder("0,00").fill(cents(100));
    await dialog.getByText("Lançamento pago").click();
    await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Lazer: R\$ 600 livres.*25 usados de.*100 comprometidos, R\$.500 livres depois/ })).toBeVisible();
    await expect(page.getByText("Comprometido", { exact: true })).toBeVisible();
  });
});
