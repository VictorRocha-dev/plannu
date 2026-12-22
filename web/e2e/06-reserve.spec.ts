import { expect, test } from "@playwright/test";
import { cents, dialog } from "./helpers";

test.describe("emergency reserve (Reserva)", () => {
  test("the wizard creates the reserve and Guardar / Resgatar move its balance", async ({ page }) => {
    await page.goto("/reserva");
    await page.getByRole("button", { name: "Vamos começar" }).click();

    await expect(page.getByText("Quanto você quer ter?")).toBeVisible();
    await page.getByPlaceholder("0,00").fill(cents(3000));
    await page.getByText("6 meses", { exact: true }).click();
    await expect(page.getByText("R$ 18.000,00", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Onde o dinheiro vai ficar?")).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Quanto já tem e quanto rende?")).toBeVisible();
    await page.getByPlaceholder("0,00").fill(cents(1000));
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Como você quer chegar lá?")).toBeVisible();
    await page.getByPlaceholder("0,00").fill(cents(500));
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByText("Confira sua reserva")).toBeVisible();
    await page.getByRole("button", { name: "Criar minha reserva" }).click();
    await expect(page.getByText("Sua reserva está pronta")).toBeVisible();
    await page.getByRole("button", { name: "Ver minha reserva" }).click();

    await expect(page.getByText("R$1.000,00", { exact: true })).toBeVisible();
    await expect(page.getByText("de R$ 18.000,00", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await dialog(page).getByPlaceholder("0,00").fill(cents(250));
    await page.getByRole("button", { name: "Guardar R$ 250,00" }).click();
    await expect(dialog(page).getByText("R$ 250 guardados")).toBeVisible();
    await dialog(page).getByRole("button", { name: "Pronto" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByText("R$1.250,00", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Resgatar", exact: true }).click();
    await dialog(page).getByPlaceholder("0,00").fill(cents(100));
    await page.getByRole("button", { name: "Resgatar R$ 100,00" }).click();
    await expect(dialog(page).getByText("Tudo bem usar. É para isso que ela existe.")).toBeVisible();
    await dialog(page).getByRole("button", { name: "Pronto" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByText("R$1.150,00", { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByText("R$1.150,00", { exact: true })).toBeVisible();
  });
});
