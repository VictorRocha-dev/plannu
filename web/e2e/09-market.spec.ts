import { expect, test } from "@playwright/test";
import { dialog, unique } from "./helpers";

// Buscar (market), the asset page and Favoritos (watchlist). Prices come from e2e/stub-market.cjs, never from the providers:
// VALE3 R$ 60,00 (-0,50%), PETR4 R$ 40,00, HGLG11 R$ 150,00, BOVA11 R$ 120,00.
test.describe.configure({ mode: "serial" });

/** Investimentos asks for its first steps once per database: when 08 did not run before, follow the market only. */
async function openInvestments(page: import("@playwright/test").Page, path: string) {
  await page.goto("/investimentos");
  const start = page.getByRole("button", { name: "Vamos começar" });
  const tabs = page.getByRole("navigation", { name: "Seções de investimentos" });
  await expect(start.or(tabs)).toBeVisible();
  if (await start.isVisible()) {
    await start.click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("checkbox", { name: "Ainda não tenho, quero só acompanhar" }).check({ force: true });
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Concluir" }).click();
    await page.getByRole("button", { name: "Explorar o mercado" }).click();
    await expect(tabs).toBeVisible();
  }
  await page.goto(path);
}

test.describe("market and watchlist", () => {
  test("Buscar finds papers by code or name, per kind, and says when nothing matches", async ({ page }) => {
    await openInvestments(page, "/investimentos/buscar");
    const search = page.getByRole("searchbox", { name: "Buscar ações pelo código ou nome" });
    await search.fill("vale");
    await expect(page.getByText("1 resultado para “vale”")).toBeVisible();
    const row = page.getByRole("link", { name: /^VALE3/ });
    await expect(row).toContainText("R$ 60,00");
    await expect(row).toContainText("-0,50%");
    await expect(page.getByRole("link", { name: /^PETR4/ })).toHaveCount(0);

    await search.fill("petrobras");
    await expect(page.getByRole("link", { name: /^PETR4/ })).toBeVisible();

    await search.fill("zzzz");
    await expect(page.getByText("Nada encontrado com “zzzz”. Confira o código no app da corretora.")).toBeVisible();

    await page.getByRole("radio", { name: "FIIs" }).check({ force: true });
    await page.getByRole("searchbox", { name: "Buscar fundos imobiliários pelo código ou nome" }).fill("hglg");
    await expect(page.getByRole("link", { name: /^HGLG11/ })).toContainText("R$ 150,00");
  });

  test("the asset page shows the price and the star puts it in Favoritos and takes it out", async ({ page }) => {
    await openInvestments(page, "/investimentos/buscar");
    await page.getByRole("searchbox", { name: "Buscar ações pelo código ou nome" }).fill("vale");
    await page.getByRole("link", { name: /^VALE3/ }).click();
    await expect(page.getByRole("heading", { name: "VALE3" })).toBeVisible();
    await expect(page.getByText("VALE ON · Ações")).toBeVisible();
    await expect(page.getByText("Setor: Mineração")).toBeVisible();
    await expect(page.getByText("R$ 60,00", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Adicionar aos favoritos" }).click();
    await expect(page.getByRole("button", { name: "Tirar dos favoritos" })).toBeVisible();

    await page.goto("/investimentos/favoritos");
    const favorite = page.getByRole("link", { name: /^VALE3/ });
    await expect(favorite).toContainText("R$ 60,00");
    await page.getByRole("button", { name: "Opções de VALE3" }).click();
    await page.getByRole("menuitem", { name: "Tirar dos favoritos" }).click();
    await expect(favorite).toHaveCount(0);
  });

  test("a favorite can be added from the list and organised in a folder, and a folder needs a name", async ({ page }) => {
    const folder = unique("Pasta");
    await openInvestments(page, "/investimentos/favoritos");
    await page.getByRole("button", { name: "Nova pasta" }).click();
    const form = dialog(page);
    await expect(form.getByRole("button", { name: "Criar pasta" })).toBeDisabled();
    await form.getByLabel("Nome da pasta").fill(folder);
    await form.getByRole("button", { name: "Criar pasta" }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^${folder} 0`) })).toBeVisible();

    await page.getByRole("button", { name: new RegExp(`^${folder}`) }).click();
    await page.getByRole("button", { name: "Adicionar favorito" }).first().click();
    const add = dialog(page);
    await add.getByRole("searchbox", { name: "Buscar ações pelo código ou nome" }).fill("petr");
    await add.getByRole("button", { name: /PETR4/ }).click();
    await expect(add.getByText("Já é favorito")).toBeVisible();
    await add.getByRole("button", { name: "Pronto" }).click();
    await expect(page.getByRole("link", { name: /^PETR4/ })).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(`^${folder} 1`) })).toBeVisible();

    await page.getByRole("button", { name: `Opções da pasta ${folder}` }).click();
    await page.getByRole("menuitem", { name: "Excluir pasta" }).click();
    await page.getByRole("alertdialog", { name: `Excluir a pasta ${folder}?` }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^${folder}`) })).toHaveCount(0);
    await page.getByRole("button", { name: /^Todos/ }).click();
    await page.getByRole("button", { name: "Opções de PETR4" }).click();
    await page.getByRole("menuitem", { name: "Tirar dos favoritos" }).click();
    await expect(page.getByRole("link", { name: /^PETR4/ })).toHaveCount(0);
  });
});
