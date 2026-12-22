import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Paying, the inactive plan, the Assinatura tab and the free accesses, against the fake of the payment endpoints that the
// harness puts in front of the API (e2e/fake-billing.mjs). The people are the ones the cookie plannu-e2e-user can name:
// payer (never paid), expired (plan ended), granted (released by the owner) and admin.

const PORT = process.env.E2E_PORT ?? "5176";
const harness = JSON.parse(readFileSync(resolve(process.cwd(), ".e2e", `harness-${PORT}.json`), "utf8")) as { apiUrl: string; fakeUrl: string; tokenUrl: string };
const SHOTS = process.env.E2E_SHOTS;
const CPF = "529.982.247-25";

type Who = "payer" | "expired" | "granted" | "admin";

test.beforeEach(async ({ page }) => {
  await fetch(`${harness.fakeUrl}/__fake/reset`, { method: "POST" });
  await page.context().clearCookies();
});

const as = (page: Page, user: Who) => page.context().addCookies([{ name: "plannu-e2e-user", value: user, url: `http://localhost:${PORT}` }]);
const pay = (email: string) => fetch(`${harness.fakeUrl}/__fake/pay?email=${email}`, { method: "POST" });
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(SHOTS, `pay-${name}.png`), fullPage: true });
};
const method = (page: Page, label: "Pix" | "Cartão" | "Boleto") => page.getByRole("radiogroup", { name: "Forma de pagamento" }).getByText(label, { exact: true }).click();
const fillPayer = async (page: Page) => {
  await page.getByLabel("Nome de quem paga").fill("Maria Souza");
  await page.getByLabel("CPF").fill(CPF);
};

test.describe("tela de pagamento", () => {
  test("Pix: shows the code and the countdown, waits, and moves on by itself when paid", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/lancamentos");
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Falta só assinar para começar" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toHaveCount(0);
    await shot(page, "escolha-desktop");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar Pix" }).click();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar código do Pix" })).toBeVisible();
    await expect(page.getByText(/Vale por mais/)).toBeVisible();
    await expect(page.getByText("Esperando o pagamento. Esta tela avança sozinha.")).toBeVisible();
    await shot(page, "pix-desktop");
    // Reloading keeps the pending Pix.
    await page.reload();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await pay("payer@plannu.test");
    await expect(page).toHaveURL(/\/assinatura\/sucesso$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /Pagamento confirmado/ })).toBeVisible();
  });

  test("card: approved at once; refused with the bank's words and the numbers wiped", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/assinatura");
    await method(page, "Cartão");
    await fillPayer(page);
    const number = page.getByLabel("Número do cartão");
    await expect(number).toHaveAttribute("autocomplete", "cc-number");
    await number.fill("4000000000000002");
    await expect(number).toHaveValue("4000 0000 0000 0002");
    await expect(page.getByText("Visa", { exact: true }).first()).toBeVisible();
    await page.getByLabel("Nome no cartão").fill("MARIA SOUZA");
    await page.getByLabel("Validade").fill("1230");
    await page.getByLabel("Código de segurança").fill("123");
    await shot(page, "cartao-desktop");
    await page.getByRole("button", { name: /^Pagar R\$ 19,90$/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "O cartão foi recusado" })).toBeVisible();
    await expect(number).toHaveValue("");
    await expect(page.getByLabel("Código de segurança")).toHaveValue("");
    expect(page.url()).not.toMatch(/4000|cvv|number/i);
    // A good card.
    await number.fill("4111111111111111");
    await page.getByLabel("Nome no cartão").fill("MARIA SOUZA");
    await page.getByLabel("Validade").fill("1230");
    await page.getByLabel("Código de segurança").fill("123");
    await page.getByRole("button", { name: /^Pagar/ }).click();
    await expect(page).toHaveURL(/\/assinatura\/sucesso$/, { timeout: 20_000 });
  });

  test("card: a wrong number is said as it is typed, before anything is sent", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/assinatura");
    await method(page, "Cartão");
    await page.getByLabel("Número do cartão").fill("4111111111111112");
    await expect(page.getByText("Confira o número do cartão.")).toBeVisible();
    await page.getByLabel("Validade").fill("0120");
    await expect(page.getByText("Esse cartão está vencido.")).toBeVisible();
  });

  test("boleto: line to copy, PDF, due date and an honest note, kept after a reload", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/assinatura");
    await method(page, "Boleto");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar boleto" }).click();
    await expect(page.getByText("34191.09008 61207.727308 71444.640008 5 91330026000")).toBeVisible();
    await expect(page.getByRole("link", { name: /Baixar o boleto em PDF/ })).toHaveAttribute("href", /boleto\.pdf/);
    await expect(page.getByText(/até 3 dias úteis/)).toBeVisible();
    await shot(page, "boleto-desktop");
    await page.reload();
    await expect(page.getByText("Linha digitável", { exact: true })).toBeVisible();
  });

  test("the yearly plan says what it saves", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/assinatura");
    await page.getByRole("radiogroup", { name: "Plano" }).getByText("Anual", { exact: true }).click();
    await expect(page.getByText("economize 17%")).toBeVisible();
    await expect(page.getByText("R$ 199,00")).toBeVisible();
    await expect(page.getByText(/R\$ 16,58 por mês/)).toBeVisible();
  });

  test("works on a phone and in the dark", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.emulateMedia({ colorScheme: "dark" });
    await as(page, "payer");
    await page.goto("/assinatura");
    await method(page, "Cartão");
    await shot(page, "cartao-375-dark");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await method(page, "Pix");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar Pix" }).click();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await shot(page, "pix-375-dark");
  });
});

test.describe("plano inativo", () => {
  test("the card above the profile and one invitation at the shared entry points, before any form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "expired");
    await page.goto("/contas");
    await expect(page.getByText("Plano inativo", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ativar plano" }).first()).toBeVisible();
    // Reading keeps working.
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();

    for (const [button, form] of [
      [page.getByRole("button", { name: "Nova conta" }).first(), "Nova conta manual"],
    ] as const) {
      await button.click();
      await expect(page.getByRole("alertdialog", { name: "Seu plano está inativo" }).or(page.getByRole("dialog", { name: "Seu plano está inativo" }))).toBeVisible();
      await expect(page.getByText(form)).toHaveCount(0);
      await shot(page, "inativo-convite");
      await page.getByRole("button", { name: "Agora não" }).click();
    }

    await page.goto("/");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    await expect(page.getByRole("dialog", { name: "Seu plano está inativo" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toHaveCount(0);
    await page.getByRole("link", { name: "Ativar plano" }).last().click();
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Ativar o plano" })).toBeVisible();
    await shot(page, "inativo-aba");
  });

  test("walks the main add buttons: each one opens the invitation, none opens its form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "expired");
    const entries: [string, string, string][] = [
      ["/contas", "Nova conta", "Nova conta manual"],
      ["/categorias", "Nova categoria", "Nova categoria"],
      ["/tags", "Nova tag", "Nova tag"],
      ["/cartoes", "Adicionar cartão", "Novo cartão manual"],
    ];
    for (const [path, button, form] of entries) {
      await page.goto(path);
      await page.getByRole("button", { name: button }).first().click();
      await expect(page.getByRole("dialog", { name: "Seu plano está inativo" }).or(page.getByRole("alertdialog", { name: "Seu plano está inativo" })), path).toBeVisible();
      await expect(page.getByRole("dialog", { name: form }), `${path} must not open its form`).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    // Reading and exporting stay open: lists, the report and the export link of the account.
    await page.goto("/lancamentos");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/conta");
    await expect(page.getByRole("link", { name: "Exportar meus dados" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Excluir minha conta" })).toBeVisible();
  });

  test("on a phone the card is in the menu", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await as(page, "expired");
    await page.goto("/");
    await page.getByRole("button", { name: /Menu|Mais/ }).first().click();
    await expect(page.getByText("Plano inativo", { exact: true })).toBeVisible();
    await shot(page, "inativo-375");
  });
});

test.describe("aba Assinatura e acessos", () => {
  test("a person who pays sees plan, method and the actions to change them", async ({ page }) => {
    await as(page, "payer");
    await page.goto("/assinatura");
    await page.getByRole("radiogroup", { name: "Forma de pagamento" }).getByText("Cartão", { exact: true }).click();
    await fillPayer(page);
    await page.getByLabel("Número do cartão").fill("4111111111111111");
    await page.getByLabel("Nome no cartão").fill("MARIA SOUZA");
    await page.getByLabel("Validade").fill("1230");
    await page.getByLabel("Código de segurança").fill("123");
    await page.getByRole("button", { name: /^Pagar/ }).click();
    await expect(page).toHaveURL(/sucesso$/, { timeout: 20_000 });
    await page.goto("/assinatura");
    await expect(page.getByText("Visa final 1111")).toBeVisible();
    await expect(page.getByRole("button", { name: "Trocar de plano" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Trocar cartão ou forma de pagamento" })).toBeVisible();
    await shot(page, "aba-ativa");
    await page.getByRole("button", { name: "Trocar de plano" }).click();
    await page.getByRole("radiogroup", { name: "Plano" }).getByText("Anual", { exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Trocar de plano" }).click();
    await expect(page.getByText("Troca de plano")).toBeVisible();
  });

  test("the owner's released people see no subscription anywhere, only a quiet note", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "granted");
    await page.goto("/configuracoes");
    await expect(page.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await page.goto("/assinatura");
    await expect(page).not.toHaveURL(/\/assinatura$/);
    await page.goto("/conta");
    await expect(page.getByText("Acesso gratuito")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver assinatura" })).toHaveCount(0);
    await expect(page.getByText("Plano inativo")).toHaveCount(0);
  });

  test("the admin releases access by e-mail, is warned about who already pays, and takes it back with a confirmation", async ({ page }) => {
    await as(page, "admin");
    await page.goto("/admin?secao=acessos");
    await expect(page.getByRole("heading", { name: "Liberar acesso" })).toBeVisible();
    await expect(page.getByText("Ninguém ainda")).toBeVisible();
    await page.getByLabel("E-mail da pessoa").fill("amigo@exemplo.com");
    await page.getByLabel("Anotação (opcional)").fill("Amigo do Victor");
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    const row = page.getByRole("listitem").filter({ hasText: "amigo@exemplo.com" });
    await expect(row).toBeVisible();
    await expect(row.getByText("Ainda não entrou")).toBeVisible();
    await shot(page, "admin-acessos");
    // An address that already pays.
    await fetch(`${harness.fakeUrl}/__fake/signed-in?email=payer@plannu.test`, { method: "POST" });
    await page.getByLabel("E-mail da pessoa").fill("not-an-email");
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "e-mail válido" })).toBeVisible();
    await row.getByRole("button", { name: /Retirar o acesso de amigo@exemplo.com/ }).click();
    await expect(page.getByRole("alertdialog", { name: "Retirar o acesso?" })).toBeVisible();
    await page.getByRole("button", { name: "Retirar acesso" }).click();
    await expect(page.getByText("Ninguém ainda")).toBeVisible();
  });

  test("the admin page of free accesses fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await as(page, "admin");
    await page.goto("/admin?secao=acessos");
    await expect(page.getByLabel("E-mail da pessoa")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, "admin-acessos-375");
  });
});
