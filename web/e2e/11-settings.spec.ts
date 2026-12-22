import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addTransaction, createAccount, unique } from "./helpers";

// Configurações > Gerais: preferences, appearance and the exports of the data. Preferences live in the shared database, so
// each test puts back what it changed.
test.describe("settings (Gerais)", () => {
  test("the daily balance preference shows 'Saldo do dia' in Lançamentos and survives a reload", async ({ page }) => {
    const account = unique("Conta Pref");
    await createAccount(page, account, 100);
    await page.goto("/lancamentos");
    await addTransaction(page, { kind: "expense", description: "Gasto do dia", amount: 10, account });
    await expect(page.getByText("Gasto do dia")).toBeVisible();
    await expect(page.getByText("Saldo do dia")).toHaveCount(0);

    await page.goto("/configuracoes");
    const balance = page.getByRole("switch", { name: /Saldo no fim de cada dia/ });
    await expect(balance).not.toBeChecked();
    try {
      await balance.click();
      await expect(page.getByText("Preferência salva.")).toBeVisible();
      await page.reload();
      await expect(page.getByRole("switch", { name: /Saldo no fim de cada dia/ })).toBeChecked();
      await page.goto("/lancamentos");
      await expect(page.getByText("Saldo do dia").first()).toBeVisible();
    } finally {
      await page.goto("/configuracoes");
      const on = page.getByRole("switch", { name: /Saldo no fim de cada dia/ });
      if (await on.isChecked()) await on.click();
      await expect(on).not.toBeChecked();
    }
    await page.goto("/lancamentos");
    await expect(page.getByText("Saldo do dia")).toHaveCount(0);
  });

  test("the list order preference is saved and shown again after a reload", async ({ page }) => {
    await page.goto("/configuracoes");
    const order = page.getByRole("radiogroup", { name: "O que aparece primeiro" });
    await expect(order.getByRole("radio", { name: "Mais recentes" })).toBeChecked();
    try {
      await order.getByText("Mais antigos").click();
      await expect(page.getByText("Preferência salva.")).toBeVisible();
      await page.reload();
      await expect(page.getByRole("radiogroup", { name: "O que aparece primeiro" }).getByRole("radio", { name: "Mais antigos" })).toBeChecked();
    } finally {
      await page.goto("/configuracoes");
      await page.getByRole("radiogroup", { name: "O que aparece primeiro" }).getByText("Mais recentes").click();
      await expect(page.getByRole("radiogroup", { name: "O que aparece primeiro" }).getByRole("radio", { name: "Mais recentes" })).toBeChecked();
    }
  });

  test("the theme is picked in Aparência, applies at once and is kept after a reload", async ({ page }) => {
    await page.goto("/configuracoes");
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/dark/);
    await page.getByRole("radiogroup", { name: "Tema" }).getByText("Escuro").click();
    await expect(html).toHaveClass(/dark/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
    await expect(page.getByRole("radio", { name: "Escuro" })).toBeChecked();
    await page.getByRole("radiogroup", { name: "Tema" }).getByText("Claro").click();
    await expect(html).not.toHaveClass(/dark/);
  });

  test("Exportar CSV downloads every lançamento", async ({ page }) => {
    const account = unique("Conta Export");
    const description = unique("Despesa exportada");
    await createAccount(page, account, 0);
    await page.goto("/lancamentos");
    await addTransaction(page, { kind: "expense", description, amount: 12.34, account });

    await page.goto("/configuracoes");
    await expect(page.getByText(/Seu histórico começa em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Exportar CSV" }).click()]);
    expect(download.suggestedFilename()).toBe("plannu-lancamentos.csv");
    const csv = await readFile(await download.path(), "utf8");
    expect(csv.startsWith("\uFEFFData;Data da compra;Descrição;Valor;Tipo;Pago;Conta;")).toBe(true);
    const row = csv.split("\r\n").find((line) => line.includes(description));
    expect(row).toBeDefined();
    expect(row).toContain(";-12,34;Despesa;");
    expect(row).toContain(account);
  });

  test("Exportar meus dados returns a ZIP with the account's data", async ({ page }) => {
    await page.goto("/conta");
    const link = page.getByRole("link", { name: "Exportar meus dados" });
    await expect(link).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toMatch(/^plannu-meus-dados-\d{4}-\d{2}-\d{2}\.zip$/);
    const zip = await readFile(await download.path());
    // A ZIP starts with "PK" and carries the readme and the tables by name.
    expect(zip.subarray(0, 2).toString("latin1")).toBe("PK");
    const text = zip.toString("latin1");
    expect(text).toContain("LEIA-ME.txt");
    expect(text).toContain("dados/transactions.json");
    expect(text).toContain("dados/accounts.json");
  });
});
