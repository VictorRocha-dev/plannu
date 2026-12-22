import { expect, test, type Page } from "@playwright/test";
import { cents, dialog, fixture } from "./helpers";

// Investimentos. Market data never leaves the machine: e2e/stub-market.cjs answers brapi, Yahoo and the Banco Central with
// fixed data (PETR4 quotes R$ 40,00, VALE3 R$ 60,00, HGLG11 R$ 150,00). The Banco Central answers "nothing published", so
// fixed income never accrues: a CDB is worth what was put in.
// The first steps run once per database, and the other tests build on what they leave, so this file runs in order.
test.describe.configure({ mode: "serial" });

/** Closes the "Aplicação registrada" / "Resgate registrado" receipt that follows a move, leaving the holding open behind it. */
async function closeReceipt(page: Page) {
  const receipt = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Pronto" }) });
  await expect(receipt).toBeVisible();
  // The receipt re-renders when the portfolio refreshes behind it, which can swallow the first click: click until it goes.
  await expect(async () => {
    if (await receipt.isVisible()) await receipt.getByRole("button", { name: "Pronto" }).click({ timeout: 2000 });
    await expect(receipt).toBeHidden({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

test.describe("investments", () => {
  test("the first steps create the account and the investments, and the home shows the totals", async ({ page }) => {
    await page.goto("/investimentos");
    await page.getByRole("button", { name: "Vamos começar" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("checkbox", { name: "Renda fixa" }).check({ force: true });
    await page.getByRole("checkbox", { name: "Ações" }).check({ force: true });
    await page.getByRole("button", { name: "Continuar" }).click();

    await page.getByRole("button", { name: "CDB", exact: true }).click();
    const form = dialog(page);
    await expect(form.getByRole("button", { name: "Adicionar", exact: true })).toBeDisabled();
    await form.getByLabel("Valor investido").fill(cents(1000));
    await form.getByRole("button", { name: "Adicionar R$ 1.000,00" }).click();
    await expect(page.getByRole("heading", { name: "1 investimento · R$ 1.000,00" })).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();

    await page.getByRole("searchbox", { name: "Buscar ações pelo código ou nome" }).fill("petr");
    await page.getByRole("button", { name: /PETR4/ }).click();
    await form.getByLabel("Quantidade").fill("10");
    await form.getByLabel("Preço por unidade").fill(cents(30));
    await form.getByRole("button", { name: "Adicionar R$ 300,00" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("2 investimentos", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Salvar 2 investimentos" }).click();
    await expect(page.getByRole("heading", { name: "Seus investimentos estão aqui" })).toBeVisible();
    await expect(page.getByText("2 investimentos em Investimentos", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Ver meus investimentos" }).click();

    const total = page.getByRole("region", { name: "Total investido hoje" });
    await expect(total).toContainText("R$ 1.400,00");
    await expect(total).toContainText("Aplicado");
    await expect(total).toContainText("R$ 1.300,00");
    await expect(page.getByRole("button", { name: /Renda fixa: 71,4%, R\$ 1\.000,00/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Ações: 28,6%, R\$ 400,00/ })).toBeVisible();
  });

  test("the portfolio lists each holding with what it earned, and the search narrows it", async ({ page }) => {
    await page.goto("/investimentos/carteira");
    await expect(page.getByText("Total na carteira")).toBeVisible();
    await expect(page.getByText("R$1.400,00", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Renda fixa" })).toContainText("R$ 1.000,00");
    const stock = page.getByRole("button", { name: /^PETR4 10 ações/ });
    await expect(stock).toContainText(/Investido\s*R\$ 300,00/);
    await expect(stock).toContainText(/Valor atual\s*R\$ 400,00/);
    await expect(stock).toContainText("R$ 100,00");
    await expect(stock).toContainText("33,33%");

    await page.getByRole("searchbox", { name: "Buscar na carteira" }).fill("petr");
    await expect(stock).toBeVisible();
    await expect(page.getByRole("button", { name: /^CDB/ })).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Buscar na carteira" }).fill("zzz");
    await expect(stock).toHaveCount(0);
  });

  test("buying more and selling update the quantity, and selling more than owned is refused", async ({ page }) => {
    await page.goto("/investimentos/carteira");
    await page.getByRole("button", { name: /^PETR4 10 ações/ }).click();
    const drawer = dialog(page);
    await expect(drawer.getByText("Vale hoje")).toBeVisible();
    await expect(drawer.getByText("10 ações × R$ 40,00")).toBeVisible();

    await drawer.getByRole("button", { name: "Investir mais" }).click();
    const move = page.getByRole("dialog").last();
    await move.getByLabel("Quantidade").fill("5");
    await move.getByLabel("Preço por unidade").fill(cents(40));
    await move.getByRole("button", { name: /^Dinheiro de/ }).click();
    await page.getByRole("option", { name: "Investido antes do Plannu" }).click();
    await move.getByRole("button", { name: "Investir R$ 200,00" }).click();
    await closeReceipt(page);
    await expect(page.getByRole("dialog").getByText("15 ações × R$ 40,00")).toBeVisible();

    await page.getByRole("dialog").getByRole("button", { name: "Vender" }).click();
    const sell = page.getByRole("dialog").last();
    await sell.getByLabel("Quantidade vendida").fill("20");
    await sell.getByLabel("Preço de venda por ação").fill(cents(40));
    await expect(sell.getByText("Você tem 15 ações.")).toBeVisible();
    await expect(sell.getByRole("button", { name: /^Vender/ })).toBeDisabled();
    await sell.getByLabel("Quantidade vendida").fill("5");
    await sell.getByRole("button", { name: "Vender R$ 200,00" }).click();
    await closeReceipt(page);
    await expect(page.getByRole("dialog").getByText("10 ações × R$ 40,00")).toBeVisible();
  });

  test("a new fund is added from Novo investimento, renamed, and deleted", async ({ page }) => {
    await page.goto("/investimentos/carteira");
    await page.getByRole("button", { name: "Novo investimento" }).first().click();
    const form = dialog(page);
    await expect(form.getByText("Escolha o tipo para começar.")).toBeVisible();
    await form.getByRole("button", { name: "Fundos", exact: true }).click();
    await expect(form.getByRole("button", { name: "Salvar", exact: true })).toBeDisabled();
    await form.getByLabel("Nome do fundo").fill("Fundo Multimercado Teste");
    await form.getByLabel("Valor investido").fill(cents(500));
    await form.getByRole("button", { name: "Salvar R$ 500,00" }).click();
    await expect(form).toBeHidden();

    const fund = page.getByRole("button", { name: /^Fundo Multimercado Teste/ });
    await expect(fund).toContainText(/Valor atual\s*R\$ 500,00/);
    await expect(page.getByText("R$1.900,00", { exact: true })).toBeVisible();

    await fund.click();
    await dialog(page).getByRole("button", { name: "Mais ações" }).click();
    await page.getByRole("menuitem", { name: "Editar" }).click();
    const edit = page.getByRole("dialog", { name: "Editar investimento" });
    await edit.getByLabel("Nome").fill("");
    await expect(edit.getByText("Informe um nome.").first()).toBeVisible();
    await expect(edit.getByRole("button", { name: "Salvar" })).toBeDisabled();
    await edit.getByLabel("Nome").fill("Fundo Renomeado");
    await edit.getByRole("button", { name: "Salvar" }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Fundo Renomeado" })).toBeVisible();

    await page.getByRole("dialog").getByRole("button", { name: "Mais ações" }).click();
    await page.getByRole("menuitem", { name: "Excluir investimento" }).click();
    await page.getByRole("alertdialog", { name: "Excluir Fundo Renomeado?" }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Fundo Renomeado/ })).toHaveCount(0);
    await expect(page.getByText("R$1.400,00", { exact: true })).toBeVisible();
  });

  test("the B3 import refuses a file it does not recognise, previews a CSV, imports it and can undo it", async ({ page }) => {
    await page.goto("/investimentos/carteira");
    await page.getByRole("button", { name: "Mais opções" }).click();
    await page.getByRole("menuitem", { name: "Importar da B3" }).click();
    const form = dialog(page);
    await expect(form.getByRole("heading", { name: "Importar da B3" })).toBeVisible();
    await form.getByRole("button", { name: "Continuar" }).click();
    await expect(form.getByRole("heading", { name: "Escolha os arquivos" })).toBeVisible();

    await form.locator('input[type="file"]').setInputFiles(fixture("not-a-statement.csv"));
    await expect(form.getByText(/not-a-statement\.csv: não parece um extrato/)).toBeVisible();
    await expect(form.getByRole("button", { name: "Ver prévia" })).toBeDisabled();

    const importFile = async () => {
      await form.locator('input[type="file"]').setInputFiles(fixture("b3-trades.csv"));
      await form.getByRole("button", { name: "Ver prévia" }).click();
      await expect(form.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
      await expect(form.getByText("VALE3").first()).toBeVisible();
      await form.getByRole("button", { name: /^Importar \d+ movimentos?$/ }).click();
      await expect(form.getByRole("heading", { name: "Importação concluída" })).toBeVisible();
    };

    await importFile();
    await form.getByRole("button", { name: "Desfazer importação" }).click();
    await expect(page.getByText("Importação desfeita.")).toBeVisible();
    await expect(form).toBeHidden();
    await expect(page.getByRole("button", { name: /^VALE3/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Mais opções" }).click();
    await page.getByRole("menuitem", { name: "Importar da B3" }).click();
    await form.getByRole("button", { name: "Continuar" }).click();
    await importFile();
    await form.getByRole("button", { name: "Ver carteira" }).click();

    const vale = page.getByRole("button", { name: /^VALE3 15 ações/ });
    await expect(vale).toContainText(/Investido\s*R\$ 910,00/);
    await expect(vale).toContainText(/Valor atual\s*R\$ 900,00/);
    await expect(page.getByText("R$2.300,00", { exact: true })).toBeVisible();

    // The same file again brings nothing new: its lines are recognised as already imported.
    await page.getByRole("button", { name: "Mais opções" }).click();
    await page.getByRole("menuitem", { name: "Importar da B3" }).click();
    await form.getByRole("button", { name: "Continuar" }).click();
    await form.locator('input[type="file"]').setInputFiles(fixture("b3-trades.csv"));
    await form.getByRole("button", { name: "Ver prévia" }).click();
    await expect(form.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();
    await expect(form.getByRole("button", { name: "Importar", exact: true })).toBeDisabled();
    await form.getByRole("button", { name: "Cancelar" }).or(form.getByRole("button", { name: "Fechar" })).first().click();
    await expect(form).toBeHidden();
  });
});
