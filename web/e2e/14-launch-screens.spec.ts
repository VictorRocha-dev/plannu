import { expect, test } from "@playwright/test";

// Launch screens: the pricing page with its two paths, the payment success screen and Configurações > Open Finance.
// The test stack sets neither NEXT_PUBLIC_SOURCE_URL nor NEXT_PUBLIC_MCP_URL, so it covers the "not available yet" states.
test.describe("launch screens", () => {
  test("/precos explains the two paths and answers the questions", async ({ page }) => {
    await page.goto("/precos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("nosso servidor ou no seu");
    const hosted = page.getByRole("region", { name: "No nosso servidor" });
    await expect(hosted).toContainText("R$ 19,90");
    await expect(hosted).toContainText("7 dias grátis");
    await expect(page.getByRole("region", { name: "No seu servidor" })).toContainText("Grátis");
    // Only the monthly plan exists: no yearly choice anywhere.
    await expect(page.getByText("Anual")).toHaveCount(0);
    // No repository yet: no button, and the text says so.
    await expect(page.getByRole("link", { name: /Hospedar por conta própria/ })).toHaveCount(0);
    await expect(page.getByText("O código será publicado em breve")).toBeVisible();
    await page.getByText("O que acontece com os meus dados depois do teste?").click();
    await expect(page.getByText("modo somente leitura")).toBeVisible();
  });

  test("/assinatura/sucesso has nothing to confirm where the login is off, and goes back to /assinatura", async ({ page }) => {
    // The test stack runs with the login off: there is no subscription row, so there is no payment to celebrate or wait for.
    await page.goto("/assinatura/sucesso");
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByText("Pagamento confirmado")).toHaveCount(0);
  });

  test("Configurações has the Open Finance tab, 'Em breve' while the connector address is not set", async ({ page }) => {
    await page.goto("/configuracoes");
    await page.getByRole("link", { name: "Open Finance" }).click();
    await expect(page).toHaveURL(/\/open-finance$/);
    await expect(page.getByRole("heading", { name: "Conectar o Open Finance" })).toBeVisible();
    await expect(page.getByText("Em breve", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar endereço" })).toHaveCount(0);
    await expect(page.getByText("O que cada lado enxerga")).toBeVisible();
    await expect(page.getByText("Como desconectar")).toBeVisible();
  });

  test("the terms and the privacy policy describe the product of today", async ({ page }) => {
    await page.goto("/termos");
    await expect(page.getByText("versão 2026-12-21-preliminar")).toBeVisible();
    await expect(page.getByText("mesma proteção dos dados de quem assina")).toBeVisible();
    await page.goto("/privacidade");
    await expect(page.getByText("exatamente a mesma proteção")).toBeVisible();
    await expect(page.getByText("Assistentes de IA e Open Finance")).toBeVisible();
  });

  test("a page that does not exist shows Yel and the way home", async ({ page }) => {
    await page.goto("/nao-existe-mesmo");
    await expect(page.getByRole("heading", { name: "Não encontramos esta página" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ir para o início" })).toBeVisible();
  });
});
