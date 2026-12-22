import { expect, test } from "@playwright/test";

// Launch screens: the pricing page with its two paths, the payment success screen and Configurações > Open Finance.
// The test stack sets neither NEXT_PUBLIC_SOURCE_URL nor NEXT_PUBLIC_MCP_URL, so it covers the "not available yet" states.
test.describe("launch screens", () => {
  test("/precos shows the two ways to someone signed in, whose home is the app", async ({ page }) => {
    await page.goto("/precos");
    const hosted = page.getByRole("article", { name: "Plannu Cloud" });
    await expect(hosted).toContainText("R$ 19,90");
    await expect(page.getByText(/dias grátis|teste grátis/i)).toHaveCount(0);
    const self = page.getByRole("article", { name: "No seu servidor" });
    // Each card lists its own points; what both have is said once, below them.
    await expect(hosted.getByRole("listitem").first()).toBeVisible();
    await expect(self.getByRole("listitem").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nos dois, o app inteiro" })).toBeVisible();
    await expect(self).toContainText("Grátis");
    // No repository yet: the button is there, says so and goes nowhere.
    await expect(self.getByRole("button", { name: "Código em breve" })).toHaveAttribute("aria-disabled", "true");
    await page.getByText("O que acontece com os meus dados se eu parar de pagar?").click();
    await expect(page.getByText("modo somente leitura")).toBeVisible();
  });

  test("/assinatura/sucesso never celebrates a payment the API has not confirmed", async ({ page }) => {
    // The test user is a courtesy account: its subscription is not an active paid one, so there is nothing to celebrate.
    await page.goto("/assinatura/sucesso");
    await expect(page.getByText("Estamos confirmando o seu pagamento")).toBeVisible();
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
    await expect(page.getByText("versão 2026-12-23")).toBeVisible();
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
