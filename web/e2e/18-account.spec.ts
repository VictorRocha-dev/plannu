import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The account, end to end against the real API: create it, accept newer terms, ask for the deletion, wait, download the data
// meanwhile, go back, and the owner who cannot delete. Each test makes up its own person (the cookie plannu-e2e-user, `acc-abc`):
// that person has to accept the terms like a real one, which the other specs' users do not.
// Set ACC_SHOTS to a folder to also save a screenshot of every screen.

const PORT = process.env.E2E_PORT ?? "5176";
const harness = JSON.parse(readFileSync(resolve(process.cwd(), ".e2e", `harness-${PORT}.json`), "utf8")) as { apiUrl: string; tokenUrl: string; pg: string };
const SHOTS = process.env.ACC_SHOTS;

const fresh = () => `acc-${Math.random().toString(36).slice(2, 8)}`;
const psql = (sql: string) => execFileSync("docker", ["exec", harness.pg, "psql", "-U", "plannu", "-d", "plannu", "-tAc", sql], { encoding: "utf8" });

async function api<T = unknown>(user: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const { access_token } = (await (await fetch(`${harness.tokenUrl}${harness.tokenUrl.includes("?") ? "&" : "?"}user=${user}`)).json()) as { access_token: string };
  const response = await fetch(`${harness.apiUrl}${path}`, { method, headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: (await response.json().catch(() => null)) as T };
}

type Me = { terms: { currentVersion: string }; account: { state: string; deletionScheduledFor: string | null } };

/** A person who already created the account (name and terms), as someone who signed up some time ago. */
async function signedUp(user: string, name = "Pessoa Teste") {
  const me = (await api<Me>(user, "GET", "/me")).body;
  await api(user, "PATCH", "/me", { name });
  await api(user, "POST", "/me/terms", { version: me.terms.currentVersion });
}

const as = (page: Page, user: string) => page.context().addCookies([{ name: "plannu-e2e-user", value: user, url: `http://localhost:${PORT}` }]);

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.addStyleTag({ content: '[aria-label="Aviso de cookies"] { display: none !important; }' });
  await page.screenshot({ path: resolve(SHOTS, `acc-${name}.png`), fullPage: true });
}

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async ({ page }) => {
  await page.context().clearCookies();
});

test("creating the account saves the name and the acceptance of the terms in the API", async ({ page }) => {
  const user = fresh();
  await as(page, user);
  await page.goto("/");
  await expect(page).toHaveURL(/\/criar-conta$/);
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  await shot(page, "01-create");

  const name = page.getByLabel("Seu nome");
  await name.fill("  Marina   Alves ");
  await page.getByRole("button", { name: "Criar conta" }).click();
  // The box is required: nothing was sent.
  await expect(page).toHaveURL(/\/criar-conta$/);
  expect((await api<Me>(user, "GET", "/me")).body.terms).toMatchObject({ acceptanceRequired: true });

  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).not.toHaveURL(/\/criar-conta/);
  const me = (await api<{ name: string; terms: { acceptanceRequired: boolean; acceptedVersion: string } }>(user, "GET", "/me")).body;
  expect(me.name).toBe("Marina Alves");
  expect(me.terms.acceptanceRequired).toBe(false);

  await page.goto("/conta");
  await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
  await expect(page.getByLabel("Nome")).toHaveValue("Marina Alves");
  await shot(page, "02-account");
});

test("newer terms ask for the acceptance again, with what changed", async ({ page }) => {
  const user = fresh();
  await signedUp(user);
  // Someone who accepted an older version.
  psql(`UPDATE users SET terms_version = '2026-01-01-antiga' WHERE email = '${user}@plannu.test'`);
  await as(page, user);
  await page.goto("/conta");
  await expect(page).toHaveURL(/\/termos\/aceitar/);
  await expect(page.getByRole("heading", { name: "Atualizamos nossos termos" })).toBeVisible();
  await expect(page.getByText(/prazo de 7 dias/)).toBeVisible();
  await shot(page, "03-new-terms");

  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Aceitar e continuar" }).click();
  await expect(page).not.toHaveURL(/\/termos\/aceitar/);
  expect((await api<{ terms: { acceptanceRequired: boolean } }>(user, "GET", "/me")).body.terms.acceptanceRequired).toBe(false);
  await page.goto("/conta");
  await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
});

test("deleting the account: the date, the wait page everywhere, the data meanwhile, and going back", async ({ page }) => {
  const user = fresh();
  await signedUp(user, "Carlos Lima");
  await as(page, user);
  await page.goto("/conta");
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page.getByText("Baixar meus dados").first()).toBeVisible();
  await shot(page, "04-delete-confirm");

  // The word has to be typed: the button does nothing before it.
  await page.getByRole("button", { name: "Excluir minha conta" }).last().click({ force: true });
  expect((await api<Me>(user, "GET", "/me")).body.account.state).toBe("ACTIVE");
  await page.getByLabel(/Digite EXCLUIR/).fill("excluir");
  await page.getByRole("button", { name: "Excluir minha conta" }).last().click();

  await expect(page).toHaveURL(/\/conta\/exclusao$/);
  await expect(page.getByRole("heading", { name: /Sua conta será excluída em \d{2}\/\d{2}\/\d{4}/ })).toBeVisible();
  const scheduled = (await api<Me>(user, "GET", "/me")).body.account;
  expect(scheduled.state).toBe("DELETION_SCHEDULED");
  await shot(page, "05-waiting");

  // Any page of the account leads there, and the session is still the person's (no sign-in again).
  for (const path of ["/lancamentos", "/conta", "/"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/conta\/exclusao$/);
  }

  // The data stays downloadable while it waits.
  const archive = await page.request.get("/api/conta/exportar");
  expect(archive.status()).toBe(200);
  expect(archive.headers()["content-type"]).toContain("zip");
  const csv = await page.request.get("/api/export");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("csv");
  // Anything else is closed.
  expect((await api(user, "GET", "/accounts")).status).toBe(403);

  await page.getByRole("button", { name: "Voltar atrás" }).click();
  await expect(page).not.toHaveURL(/\/conta\/exclusao/);
  expect((await api<Me>(user, "GET", "/me")).body.account.state).toBe("ACTIVE");
  await page.goto("/conta");
  await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Excluir minha conta" })).toBeVisible();
  await shot(page, "06-restored");
});

test("it is too late to go back once the server began deleting", async ({ page }) => {
  const user = fresh();
  await signedUp(user);
  expect((await api(user, "DELETE", "/me")).status).toBe(200);
  psql(`UPDATE users SET purge_started_at = now() WHERE email = '${user}@plannu.test'`);
  await as(page, user);
  await page.goto("/conta/exclusao");
  await page.getByRole("button", { name: "Voltar atrás" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/conta\/exclusao$/);
  await shot(page, "07-too-late");
});

test("the owner's account cannot be deleted", async ({ page }) => {
  expect((await api("admin", "DELETE", "/me")).status).toBe(403);
  await as(page, "admin");
  await page.goto("/conta");
  await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
  const open = page.getByRole("button", { name: "Excluir minha conta" });
  if (await open.count()) {
    await open.click();
    await page.getByLabel(/Digite EXCLUIR/).fill("EXCLUIR");
    await page.getByRole("button", { name: "Excluir minha conta" }).last().click();
  }
  await expect(page.getByText(/não pode ser excluída/)).toBeVisible();
  await expect(page).toHaveURL(/\/conta$/);
  await shot(page, "08-owner");
});
