import { expect, test, type Page } from "@playwright/test";
import { unique } from "./helpers";

// Agenda, on the current month: everything is created for "hoje", so the month grid always shows it.
/** Opens the details of a compromisso from the month grid. */
async function openItem(page: Page, title: string) {
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await expect(page.getByRole("button", { name: "Excluir compromisso" })).toBeVisible();
}

test.describe("agenda", () => {
  test("a compromisso is created from the drawer, completed, edited and deleted", async ({ page }) => {
    const title = unique("Dentista");
    const renamed = `${title} remarcado`;
    await page.goto("/agenda");
    await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
    const pending = page.getByRole("button", { name: /^Compromissos \d+$/ });
    const before = Number((await pending.innerText()).replace(/\D/g, ""));
    // Paid bills count as "Concluídos" too, so only the change is asserted.
    const doneCount = async () => Number((await page.getByRole("button", { name: /^Concluídos \d+$/ }).innerText()).replace(/\D/g, ""));
    const done = await doneCount();

    await page.getByRole("button", { name: "Novo compromisso" }).first().click();
    const form = page.getByRole("dialog", { name: "Novo compromisso" });
    await form.getByRole("button", { name: "Salvar compromisso" }).click();
    await expect(form.getByText("Informe o que é o compromisso.")).toBeVisible();

    await form.getByLabel("O que é").fill(title);
    await form.getByLabel("Local").fill("Clínica Centro");
    await form.getByRole("button", { name: "Hoje", exact: true }).click();
    await form.getByRole("button", { name: "Salvar compromisso" }).click();
    await expect(form).toBeHidden();
    await expect(pending).toHaveText(new RegExp(`${before + 1}$`));
    await expect(page.getByRole("button", { name: new RegExp(title) }).first()).toBeVisible();

    // The summary of today counts it and names the next one.
    await expect(page.getByRole("region", { name: "Resumo" })).toContainText(title);

    await openItem(page, title);
    await expect(page.getByText("Clínica Centro")).toBeVisible();
    await page.getByRole("button", { name: "Concluir" }).click();
    await expect.poll(doneCount).toBe(done + 1);
    await openItem(page, title);
    await page.getByRole("button", { name: "Reabrir" }).click();
    await expect.poll(doneCount).toBe(done);

    await openItem(page, title);
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Editar compromisso" });
    await edit.getByLabel("O que é").fill(renamed);
    await edit.getByRole("button", { name: "Salvar compromisso" }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole("button", { name: new RegExp(renamed) }).first()).toBeVisible();

    await openItem(page, renamed);
    await page.getByRole("button", { name: "Excluir compromisso" }).click();
    await page.getByRole("alertdialog", { name: "Excluir compromisso?" }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByRole("button", { name: new RegExp(renamed) })).toHaveCount(0);
    await expect(pending).toHaveText(new RegExp(`${before}$`));
  });

  test("the quick bar understands a line of text and says what it understood", async ({ page }) => {
    const title = unique("Reuniao");
    await page.goto("/agenda");
    const bar = page.getByRole("textbox", { name: "Adicionar compromisso rápido" });
    await bar.fill("   ");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Escreva o que é o compromisso." })).toBeVisible();

    await bar.fill(`${title} hoje 14h`);
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(page.getByText(/às 14:00/)).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(title) }).first()).toBeVisible();
    await expect(bar).toHaveValue("");

    await openItem(page, title);
    await page.getByRole("button", { name: "Excluir compromisso" }).click();
    await page.getByRole("alertdialog", { name: "Excluir compromisso?" }).getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
  });
});
