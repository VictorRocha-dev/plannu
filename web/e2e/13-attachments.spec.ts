import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { cents, createAccount, dialog, filterByOrigin, fixture, unique } from "./helpers";

// Attachments of a lançamento: images and PDF, checked by content (not by name), saved with the lançamento.
test.describe("attachments", () => {
  test("files are attached to an expense, refused when they are not an image or PDF, downloaded and removed", async ({ page }) => {
    const account = unique("Conta Anexo");
    await createAccount(page, account, 0);
    await page.goto("/lancamentos");

    await page.getByRole("button", { name: "Lançamento", exact: true }).click();
    await page.getByRole("menuitem", { name: /Nova despesa/ }).click();
    const form = dialog(page);
    await form.getByPlaceholder("Adicione uma descrição para o lançamento").fill("Compra com recibo");
    await form.getByPlaceholder("0,00").fill(cents(20));
    await form.getByPlaceholder("Buscar conta").click();
    await page.getByRole("option", { name: account }).first().click();
    await form.getByRole("button", { name: "Anexo", exact: true }).click();

    const input = form.locator('input[type="file"]');
    await input.setInputFiles(fixture("notes.txt"));
    await expect(form.getByText("notes.txt: Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF.")).toBeVisible();
    await expect(form.getByRole("button", { name: "Remover notes.txt" })).toHaveCount(0);

    await input.setInputFiles([fixture("receipt.png"), fixture("invoice.pdf")]);
    await expect(form.getByText("receipt.png")).toBeVisible();
    await expect(form.getByText("invoice.pdf")).toBeVisible();
    await expect(form.getByText("2 de 10.")).toBeVisible();
    await form.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(form).toBeHidden();

    await filterByOrigin(page, account);
    await page.getByText("Compra com recibo").click();
    const attachments = page.getByRole("region", { name: "Anexos" });
    await expect(attachments.getByText("receipt.png")).toBeVisible();
    await expect(attachments.getByText("invoice.pdf")).toBeVisible();

    const [download] = await Promise.all([page.waitForEvent("download"), attachments.getByRole("link", { name: "Baixar receipt.png" }).click()]);
    expect(download.suggestedFilename()).toBe("receipt.png");
    expect((await readFile(await download.path())).equals(await readFile(fixture("receipt.png")))).toBe(true);

    await page.getByRole("button", { name: /^Observação/ }).click();
    // The details drawer stays open behind the edit form.
    const edit = page.getByRole("dialog").last();
    await edit.getByRole("button", { name: "Remover invoice.pdf" }).click();
    await edit.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Lançamento atualizado.")).toBeVisible();

    // Read it again from the server, as a new visit would.
    await page.reload();
    await filterByOrigin(page, account);
    await page.getByText("Compra com recibo").click();
    await expect(page.getByRole("region", { name: "Anexos" }).getByText("receipt.png")).toBeVisible();
    await expect(page.getByText("invoice.pdf")).toHaveCount(0);
    await page.getByRole("button", { name: "Excluir lançamento" }).click();
    await page.getByRole("alertdialog", { name: "Excluir lançamento?" }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByText("Compra com recibo")).toHaveCount(0);
  });
});
