import { expect, test, type Page } from "@playwright/test";

// The landing page of a signed-out visitor. The server runs without the repository address, the demo and the company data (see
// playwright.landing.config.ts), so the "soon" states and the hidden footer items are what is checked here.

test.beforeEach(async ({ context, baseURL }) => {
  // The cookie notice was already read, so it never covers a button.
  await context.addCookies([{ name: "plannu_cookies", value: "1", url: baseURL! }]);
});

const trackErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const jump = (page: Page, y: number) => page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);

test("every link of the menu leads to a section, and the code button is honest", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Principal" }).getByRole("link");
  await expect(links).toHaveText(["Recursos", "Demo", "Preços", "Hospedar"]);
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")!))) await expect(page.locator(href)).toHaveCount(1);
  const github = page.locator("header [data-cta=source]");
  await expect(github).toHaveAttribute("aria-disabled", "true");
  await expect(github).not.toHaveAttribute("href", /.+/);
  await expect(page.getByRole("button", { name: "Demo em breve" })).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator('a[href="#"], a[href=""]')).toHaveCount(0);
  await expect(page.getByText(/dias grátis|teste grátis/i)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await page.locator("header").getByRole("link", { name: "Escolher como usar" }).click();
  await expect(page.getByRole("heading", { name: "Dois jeitos de usar. O mesmo app." })).toBeInViewport();
  expect(errors).toEqual([]);
});

test("the prices fit in one window, and the switch changes month and year", async ({ page }) => {
  await page.goto("/#precos");
  const cloud = page.getByRole("article", { name: "Plannu Cloud" });
  const self = page.getByRole("article", { name: "No seu servidor" });
  await expect(cloud).toContainText("R$ 19,90");
  await cloud.getByText("Anual", { exact: true }).click();
  await expect(cloud).toContainText("por ano");
  await expect(cloud.getByRole("link", { name: "Assinar o Plannu Cloud" })).toBeVisible();
  await expect(self).toContainText("Grátis");
  await expect(self.getByRole("button", { name: "Código em breve" })).toHaveAttribute("aria-disabled", "true");
  const [a, b] = await Promise.all([cloud.boundingBox(), self.boundingBox()]);
  expect(Math.abs(a!.height - b!.height)).toBeLessThan(2);
  expect(a!.height).toBeLessThan(900 - 72 - 90);
});

test("/precos leads to the prices of the landing page", async ({ page, request }) => {
  const response = await request.get("/precos", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()["location"]).toMatch(/\/#precos$/);
  await page.goto("/precos");
  await expect(page).toHaveURL(/\/#precos$/);
});

test("the footer hides what is not set", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Termos de uso" })).toHaveAttribute("href", "/termos");
  await expect(footer.getByRole("link", { name: "Política de privacidade" })).toHaveAttribute("href", "/privacidade");
  await expect(footer.getByRole("link", { name: /Licença AGPL-3.0/ })).toBeVisible();
  await expect(footer.getByText("{{")).toHaveCount(0);
  await expect(footer.getByText("CNPJ")).toHaveCount(0);
});

test("the tour shows one version only: pinned here, a plain list on a phone", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".lp-tour-stage")).toBeVisible();
  await expect(page.locator(".lp-tour-list")).toBeHidden();
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.locator(".lp-tour-stage")).toBeHidden();
  await expect(page.locator(".lp-tour-list")).toBeVisible();
});

test("the month goes by with the scroll and ends on day 31", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#mes .lp-pin");
  const { top, height } = await section.evaluate((el) => ({ top: el.getBoundingClientRect().top + scrollY, height: el.getBoundingClientRect().height }));
  await jump(page, top);
  await expect(section.getByText("O depósito deste mês é no dia 6.")).toBeVisible();
  await jump(page, top + height - 900);
  await expect(section.getByText("Os R$ 700 deste mês já estão guardados.")).toBeVisible();
  await expect(section.getByText("Corrida de aplicativo")).toBeVisible();
});

test("there is one Yel, he never leaps, and he never takes a click", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("[data-yel]");
  await page.evaluate(() => {
    const log: { frame: number; x: number; perch: string; count: number }[] = [];
    (window as unknown as { yel: typeof log }).yel = log;
    let frame = 0;
    const watch = () => {
      frame++;
      const all = document.querySelectorAll<HTMLElement>("[data-yel]");
      if (all[0]) log.push({ frame, x: new DOMMatrix(getComputedStyle(all[0]).transform).e, perch: all[0].closest<HTMLElement>("[data-perch]")!.dataset.perch!, count: all.length });
      requestAnimationFrame(watch);
    };
    watch();
  });
  await page.mouse.move(700, 450);
  for (const [times, by] of [[60, 60], [14, 700], [14, -600], [30, 200]]) {
    for (let i = 0; i < times; i++) {
      await page.mouse.wheel(0, by);
      await page.waitForTimeout(25);
    }
    await page.waitForTimeout(700);
  }
  const log = await page.evaluate(() => (window as unknown as { yel: { frame: number; x: number; perch: string; count: number }[] }).yel);
  expect(log.length).toBeGreaterThan(50);
  expect(new Set(log.map((l) => l.perch)).size).toBeGreaterThan(1);
  expect(Math.max(...log.map((l) => l.count))).toBe(1);
  // Frame after frame on the same edge: when he leaves the screen and comes back later, that is another visit.
  const steps = log.slice(1).map((l, i) => (l.perch === log[i].perch && l.frame === log[i].frame + 1 ? Math.abs(l.x - log[i].x) : 0));
  expect(Math.max(...steps)).toBeLessThan(12);
  await expect(page.locator("[data-perch]").first()).toHaveCSS("pointer-events", "none");
});

test("the keyboard reaches the menu, the budget bar and the questions", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  const leisure = page.getByRole("button", { name: /^Lazer/ });
  await leisure.focus();
  await page.keyboard.press("Enter");
  await expect(leisure).toHaveAttribute("aria-pressed", "true");
  const question = page.getByText("Preciso saber programar?");
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("ajuda ter familiaridade com Docker")).toBeVisible();
});

test("a 360 px phone: menu, no sideways scroll, no errors", async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Hospedar" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Abrir o menu" })).toBeFocused();
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 700) {
    await jump(page, y);
    await page.waitForTimeout(40);
  }
  expect(await noSideScroll(page)).toBe(0);
  // Nothing sticks out of the page unseen either.
  const wide = await page.locator("main section").evaluateAll((all) => all.flatMap((s) => [...s.querySelectorAll("h2,h3,p,ul,ol,a,button")]).filter((el) => el.getClientRects().length && !el.closest("pre,[aria-hidden=true],.lp-window") && el.getBoundingClientRect().right > innerWidth + 1).length);
  expect(wide).toBe(0);
  expect(errors).toEqual([]);
});

test("with reduced motion the page is complete and still", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator(".lp-tour-list")).toBeVisible();
  await expect(page.locator("#mes").getByText("Corrida de aplicativo")).toBeVisible();
  await expect(page.locator("#organizar").getByText("6 de 6")).toBeVisible();
  await expect(page.locator("#hospedar").getByText("npm run dev")).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test("the choice of hero exists only in development", async ({ page }) => {
  await page.goto("/?hero=b");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Todo o seu dinheiro em um só lugar.");
  await page.locator("[data-hero-switch]").getByRole("button", { name: "a" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Veja para onde vai o seu dinheiro.");
});
