import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Paying, the inactive plan, the Assinatura tab and the free accesses. The real API drives every path; the only fake is Asaas
// itself (e2e/fake-asaas.mjs): a card ending in 0002 is refused, any other is approved, a Pix or a boleto waits until the test pays
// it. Each test that needs a person who never paid makes up its own (the cookie plannu-e2e-user, `pay-abc`).

const PORT = process.env.E2E_PORT ?? "5176";
const harness = JSON.parse(readFileSync(resolve(process.cwd(), ".e2e", `harness-${PORT}.json`), "utf8")) as { apiUrl: string; asaasUrl: string; tokenUrl: string; pg: string };
const SHOTS = process.env.E2E_SHOTS;
const CPF = "529.982.247-25";

const fresh = (prefix: "pay" | "gr") => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
const psql = (sql: string) => execFileSync("docker", ["exec", harness.pg, "psql", "-U", "plannu", "-d", "plannu", "-tAc", sql], { encoding: "utf8" });
const tokenOf = async (who: string) => ((await (await fetch(`${harness.tokenUrl}?user=${who}`)).json()) as { access_token: string }).access_token;
const api = async (who: string, path: string, init: RequestInit = {}) =>
  fetch(`${harness.apiUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${await tokenOf(who)}`, "Content-Type": "application/json", ...init.headers } });

test.beforeEach(async ({ page }) => {
  await page.context().clearCookies();
});

const as = (page: Page, user: string) => page.context().addCookies([{ name: "plannu-e2e-user", value: user, url: `http://localhost:${PORT}` }]);
const payAll = () => fetch(`${harness.asaasUrl}/__pay`, { method: "POST" });
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  // A floating notice would sit on top of the desktop pictures; on a phone it is part of the page and stays.
  if (!name.includes("375")) await page.addStyleTag({ content: '[aria-label="Aviso de cookies"] { display: none !important; }' });
  await page.screenshot({ path: resolve(SHOTS, `pay2-${name}.png`), fullPage: true });
};
const setTheme = (page: Page, theme: "light" | "dark") => page.context().addCookies([{ name: "plannu_theme", value: theme, url: `http://localhost:${PORT}` }]);
const choose = (page: Page, group: "Plano" | "Forma de pagamento", label: string) => page.getByRole("radiogroup", { name: group }).getByText(label, { exact: true }).click();
const method = (page: Page, label: "Pix" | "Cartão" | "Boleto") => choose(page, "Forma de pagamento", label);
const fillPayer = async (page: Page) => {
  await page.getByLabel("Nome de quem paga").fill("Maria Souza");
  await page.getByLabel("CPF").fill(CPF);
};
const fillCard = async (page: Page, number = "4111111111111111") => {
  await page.getByLabel("Número do cartão").fill(number);
  await page.getByLabel("Nome no cartão").fill("MARIA SOUZA");
  await page.getByLabel("Validade").fill("1230");
  await page.getByLabel("Código de segurança").fill("123");
  await page.getByLabel("Telefone com DDD").fill("11912345678");
  await page.getByLabel("CEP").fill("01310100");
  await page.getByLabel("Número", { exact: true }).fill("100");
};
/** Someone who paid by card through the API itself, so a test can start from an active plan. */
const subscribeByCard = async (who: string) => {
  const response = await api(who, "/billing/subscribe", {
    method: "POST",
    body: JSON.stringify({ plan: "MONTHLY", method: "CREDIT_CARD", holder: { name: "Maria Souza", cpf: "52998224725", phone: "11912345678", postalCode: "01310100", addressNumber: "100" }, card: { holderName: "MARIA SOUZA", number: "4111111111111111", expiryMonth: "12", expiryYear: "2030", cvv: "123" } }),
  });
  expect(response.status).toBe(200);
};

test.describe("tela de pagamento", () => {
  test("Pix: shows the code and the countdown, waits, and moves on by itself when paid", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, fresh("pay"));
    await page.goto("/lancamentos");
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Falta só assinar para começar" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toHaveCount(0);
    // Both plans show what they cost per month and the yearly one its advantage, before anything is clicked.
    await expect(page.getByRole("radiogroup", { name: "Plano" }).getByText("economize 17%")).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Plano" }).getByText("R$ 19,90").first()).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Plano" }).getByText("R$ 16,58")).toBeVisible();
    await shot(page, "escolha-desktop");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar Pix" }).click();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar código do Pix" })).toBeVisible();
    await expect(page.getByText(/Este código expira em \d\d:\d\d/)).toBeVisible();
    await expect(page.getByText("Esperando o pagamento. Esta tela avança sozinha.")).toBeVisible();
    await shot(page, "pix-desktop");
    // Reloading keeps the pending Pix.
    await page.reload();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await payAll();
    await expect(page).toHaveURL(/\/assinatura\/sucesso$/, { timeout: 40_000 });
    await expect(page.getByRole("heading", { name: /Pagamento confirmado/ })).toBeVisible();
    // Alone on the screen, also after the layout knows that the account is active.
    await page.reload();
    await expect(page.getByRole("heading", { name: /Pagamento confirmado/ })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toHaveCount(0);
  });

  for (const sounds of [true, false]) {
    test(`copying the code is seen${sounds ? " and heard" : ", and is silent with Sons turned off"}`, async ({ page }) => {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.addInitScript((on) => {
        localStorage.setItem("yf-sounds", String(on));
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (...args) {
          document.documentElement.dataset.notes = String(Number(document.documentElement.dataset.notes ?? 0) + 1);
          return start.apply(this, args);
        };
      }, sounds);
      await as(page, fresh("pay"));
      await page.goto("/assinatura");
      await fillPayer(page);
      await page.getByRole("button", { name: "Gerar Pix" }).click();
      await page.getByRole("button", { name: "Copiar código do Pix" }).click();
      await expect(page.getByRole("button", { name: "Código copiado" })).toBeVisible();
      await expect(page.getByText("Agora é só colar no app do seu banco.")).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("br.gov.bcb.pix");
      const notes = () => page.evaluate(() => Number(document.documentElement.dataset.notes ?? 0));
      if (sounds) await expect.poll(notes).toBeGreaterThan(0);
      else expect(await notes()).toBe(0);
      // The button goes back to its first state by itself.
      await expect(page.getByRole("button", { name: "Copiar código do Pix" })).toBeVisible();
    });
  }

  test("card: refused with the bank's words and the numbers wiped, then approved", async ({ page }) => {
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await method(page, "Cartão");
    await fillPayer(page);
    await fillCard(page, "4000000000000002");
    const number = page.getByLabel("Número do cartão");
    await expect(number).toHaveValue("4000 0000 0000 0002");
    await expect(page.getByRole("img", { name: "Visa" }).first()).toBeVisible();
    await shot(page, "cartao-desktop");
    await page.getByRole("button", { name: /^Pagar R\$ 19,90$/ }).click();
    // The refusal has the whole screen, and the way back is a form without the card.
    const refused = page.getByRole("dialog");
    await expect(refused.getByText(/O cartão não foi autorizado/)).toBeVisible();
    await shot(page, "recusado-desktop");
    await refused.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(refused).toHaveCount(0);
    await expect(number).toHaveValue("");
    await expect(page.getByLabel("Código de segurança")).toHaveValue("");
    expect(page.url()).not.toMatch(/4000|cvv|number/i);
    await fillCard(page);
    await page.getByRole("button", { name: /^Pagar/ }).click();
    await expect(page).toHaveURL(/\/assinatura\/sucesso$/, { timeout: 40_000 });
  });

  test("card: a wrong number is said as it is typed, before anything is sent", async ({ page }) => {
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await method(page, "Cartão");
    await page.getByLabel("Número do cartão").fill("4111111111111112");
    await expect(page.getByText("Confira o número do cartão.")).toBeVisible();
    await page.getByLabel("Validade").fill("0120");
    await expect(page.getByText("Esse cartão está vencido.")).toBeVisible();
  });

  test("boleto: line to copy, PDF, due date and an honest note, kept after a reload", async ({ page }) => {
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await method(page, "Boleto");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar boleto" }).click();
    await expect(page.getByText("34191.09008")).toBeVisible();
    await expect(page.getByRole("link", { name: /Baixar em PDF/ })).toHaveAttribute("href", /boleto/);
    await expect(page.getByText(/até 3 dias úteis/).first()).toBeVisible();
    // A digit group is never split over two lines.
    const heights = await page.getByTestId("boleto-pending").locator("p.num span").evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2);
    await shot(page, "boleto-desktop");
    await page.reload();
    await expect(page.getByText("Linha digitável", { exact: true })).toBeVisible();
  });

  test("the yearly plan says what it saves, and the left side follows the choice", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await choose(page, "Plano", "Anual");
    await expect(page.getByText(/Cobrado R\$ 199,00 por ano, 17% mais barato/)).toBeVisible();
    await expect(page.getByText("R$ 16,58", { exact: true }).first()).toBeVisible();
  });

  test("works on a phone and in the dark", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await setTheme(page, "dark");
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await shot(page, "escolha-375-dark");
    await method(page, "Cartão");
    await shot(page, "cartao-375-dark");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // The cookie notice is at the end of the page here, not floating over the form.
    const position = await page.getByRole("region", { name: "Aviso de cookies" }).evaluate((el) => getComputedStyle(el).position);
    expect(position).toBe("relative");
    await method(page, "Pix");
    await fillPayer(page);
    await page.getByRole("button", { name: "Gerar Pix" }).click();
    await expect(page.getByAltText("QR Code do Pix")).toBeVisible();
    await shot(page, "pix-375-dark");
  });

  test("desktop in the dark", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setTheme(page, "dark");
    await as(page, fresh("pay"));
    await page.goto("/assinatura");
    await shot(page, "escolha-desktop-dark");
  });
});

test.describe("plano inativo", () => {
  test.beforeEach(async () => {
    // A person whose plan ended, for real in the API: it is made by SQL (there is no way to wait a month). The first-use guide is
    // closed while the plan is still active, because a plan that ended cannot write preferences.
    const set = (state: string) => psql(`UPDATE subscriptions SET status = '${state}', plan = 'MONTHLY', current_period_end = current_date ${state === "ACTIVE" ? "+ 30" : "- 3"} WHERE user_id = (SELECT id FROM users WHERE email = 'expired@plannu.test')`);
    await api("expired", "/billing");
    set("ACTIVE");
    const guide = await api("expired", "/preferences/onboarding", { method: "PUT", body: JSON.stringify({ status: "DONE" }) });
    expect(guide.ok).toBe(true);
    set("EXPIRED");
  });

  test("the card above the profile, no red bar, and one invitation at the shared entry points, before any form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "expired");
    await page.goto("/contas");
    await expect(page.getByText("Plano inativo", { exact: true })).toBeVisible();
    await expect(page.getByText("Assinatura vencida: modo somente leitura")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ativar plano" }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Nova conta" }).first().click();
    await expect(page.getByRole("dialog", { name: "Seu plano está inativo" }).or(page.getByRole("alertdialog", { name: "Seu plano está inativo" }))).toBeVisible();
    await expect(page.getByText("Nova conta manual")).toHaveCount(0);
    await shot(page, "inativo-convite");
    await page.getByRole("button", { name: "Agora não" }).click();

    await page.goto("/");
    await page.getByRole("button", { name: "Novo lançamento" }).first().click();
    await expect(page.getByRole("dialog", { name: "Seu plano está inativo" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toHaveCount(0);
    await page.getByRole("link", { name: "Ativar plano" }).last().click();
    await expect(page).toHaveURL(/\/assinatura$/);
    await expect(page.getByRole("heading", { name: "Ativar o plano" })).toBeVisible();
    await shot(page, "inativo-aba");
  });

  test("walks the main add buttons, the wizards and the inline edits: each one opens the invitation, none opens its form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "expired");
    const invitation = page.getByRole("dialog", { name: "Seu plano está inativo" }).or(page.getByRole("alertdialog", { name: "Seu plano está inativo" }));
    const entries: [string, string, string][] = [
      ["/contas", "Nova conta", "Nova conta manual"],
      ["/categorias", "Nova categoria", "Nova categoria"],
      ["/tags", "Nova tag", "Nova tag"],
      ["/cartoes", "Adicionar cartão", "Novo cartão manual"],
    ];
    for (const [path, button, form] of entries) {
      await page.goto(path);
      await page.getByRole("button", { name: button }).first().click();
      await expect(invitation, path).toBeVisible();
      await expect(page.getByRole("dialog", { name: form }), `${path} must not open its form`).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    // The wizards: the first screen is not the first step, it is the invitation.
    for (const [path, create, step] of [["/orcamento", "Criar orçamento", /Quanto você/i], ["/reserva", "Criar reserva", /Quanto/i]] as const) {
      await page.goto(path);
      await expect(page.getByText(/Você ainda não criou/)).toBeVisible();
      await page.getByRole("button", { name: create }).click();
      await expect(invitation, path).toBeVisible();
      await expect(page.getByRole("heading", { name: step }), `${path} must not start its wizard`).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    // The agenda's quick add is inline: focusing it already explains.
    await page.goto("/agenda");
    await page.getByRole("button", { name: /Novo compromisso/ }).first().click();
    await expect(invitation).toBeVisible();
    await page.keyboard.press("Escape");
    // Reading and exporting stay open.
    await page.goto("/lancamentos");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/conta");
    await expect(page.getByRole("heading", { name: "Excluir minha conta" })).toBeVisible();
    // The download sits inside the confirmation that the deletion button opens.
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(page.getByRole("link", { name: "Baixar meus dados" })).toBeVisible();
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
    const who = fresh("pay");
    await subscribeByCard(who);
    await as(page, who);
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

  test("canceling asks why, says the real dates, keeps the data and reaches the admin without a name", async ({ page }) => {
    const who = fresh("pay");
    const words = `Vou testar em casa ${who.slice(4)}`;
    await subscribeByCard(who);
    await as(page, who);
    await page.goto("/assinatura");
    await page.getByRole("link", { name: "Cancelar assinatura" }).click();
    await expect(page.getByRole("heading", { name: "Que pena ver você ir" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu principal" })).toHaveCount(0);
    await page.getByText("Vou hospedar por conta própria").click();
    await expect(page.getByRole("link", { name: "Ver como hospedar" })).toBeVisible();
    await page.getByRole("textbox").fill(words);
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText(/^Depois de \d\d\/\d\d\/\d{4}$/)).toBeVisible();
    // Nothing is canceled before the last button.
    expect(((await (await api(who, "/billing")).json()) as { status: string }).status).toBe("ACTIVE");
    await page.getByRole("button", { name: "Cancelar assinatura" }).click();
    await expect(page.getByRole("heading", { name: "Assinatura cancelada" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Quero também excluir minha conta" })).toHaveAttribute("href", "/conta#excluir");
    const after = (await (await api(who, "/billing")).json()) as { status: string; access: string };
    expect(after).toMatchObject({ status: "CANCELED", access: "FULL" });

    await as(page, "admin");
    await page.goto("/admin");
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText(who)).toHaveCount(0);
  });

  test("the owner has no subscription anywhere", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await as(page, "admin");
    await page.goto("/configuracoes");
    await expect(page.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await page.goto("/assinatura");
    await expect(page).not.toHaveURL(/\/assinatura$/);
  });

  test("the admin releases access by e-mail; the person gets it free and sees no subscription, only a quiet note", async ({ page, browser }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const friend = fresh("gr");
    await as(page, "admin");
    await page.goto("/admin?secao=acessos");
    await expect(page.getByRole("heading", { name: "Liberar acesso" })).toBeVisible();
    await page.getByLabel("E-mail da pessoa").fill(`${friend}@plannu.test`);
    await page.getByLabel("Anotação (opcional)").fill("Amigo do Victor");
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    const row = page.getByRole("listitem").filter({ hasText: `${friend}@plannu.test` });
    await expect(row).toBeVisible();
    await expect(row.getByText("Ainda não entrou")).toBeVisible();
    await shot(page, "admin-acessos");

    // The friend signs in with that address: everything is free and nothing about paying shows.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, baseURL: `http://localhost:${PORT}` });
    await context.addCookies([{ name: "plannu-e2e-user", value: friend, url: `http://localhost:${PORT}` }, { name: "plannu_cookies", value: "1", url: `http://localhost:${PORT}` }]);
    const guest = await context.newPage();
    await guest.goto("/conta");
    await expect(guest.getByText("Acesso gratuito")).toBeVisible();
    await expect(guest.getByRole("link", { name: "Ver assinatura" })).toHaveCount(0);
    await expect(guest.getByText("Plano inativo")).toHaveCount(0);
    await guest.goto("/configuracoes");
    await expect(guest.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await guest.goto("/assinatura");
    await expect(guest).not.toHaveURL(/\/assinatura$/);
    await context.close();

    await page.reload();
    await expect(row.getByText("Já entrou")).toBeVisible();
    await row.getByRole("button", { name: new RegExp(`Retirar o acesso de ${friend}`) }).click();
    await expect(page.getByRole("alertdialog", { name: "Retirar o acesso?" })).toBeVisible();
    await page.getByRole("button", { name: "Retirar acesso" }).click();
    await expect(row).toHaveCount(0);
  });

  test("an address that already pays is warned about, and a bad one is refused", async ({ page }) => {
    const payer = fresh("pay");
    await subscribeByCard(payer);
    await as(page, "admin");
    await page.goto("/admin?secao=acessos");
    await page.getByLabel("E-mail da pessoa").fill("not-an-email");
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "e-mail válido" })).toBeVisible();
    await page.getByLabel("E-mail da pessoa").fill(`${payer}@plannu.test`);
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(page.getByRole("status").filter({ hasText: "já paga" })).toBeVisible();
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
