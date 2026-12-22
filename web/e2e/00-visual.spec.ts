import { expect, test } from "@playwright/test";

// Screens whose content does not depend on today's date. The server decides "today" (the browser clock cannot move it),
// so month-based screens (overview, Lançamentos, reports) are covered by text assertions instead of pixels.
// This file runs first: it expects the untouched database of a new run.
test.describe("visual baselines", () => {
  test("pricing page", async ({ page }) => {
    await page.goto("/precos");
    await expect(page).toHaveScreenshot("pricing.png", { fullPage: true });
  });

  test("budget introduction", async ({ page }) => {
    await page.goto("/orcamento");
    await expect(page.getByText("O que é o orçamento")).toBeVisible();
    await expect(page).toHaveScreenshot("budget-intro.png");
  });

  test("reserve introduction", async ({ page }) => {
    await page.goto("/reserva");
    await expect(page.getByText("O que é a reserva de emergência")).toBeVisible();
    await expect(page).toHaveScreenshot("reserve-intro.png");
  });

  test("categories settings with the default categories", async ({ page }) => {
    await page.goto("/categorias");
    await expect(page.getByRole("heading", { name: "Categorias" })).toBeVisible();
    await expect(page).toHaveScreenshot("categories.png");
  });
});
