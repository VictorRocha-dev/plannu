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
  // Upright and side by side.
  expect(b!.x).toBeGreaterThan(a!.x + a!.width);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
  expect(a!.height).toBeGreaterThan(a!.width);
  // From the title to the last line, all of it below the header in one window, on a small notebook too.
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    const tall = await page.locator("#precos").evaluate((el) => [...el.querySelectorAll("li")].at(-1)!.getBoundingClientRect().bottom - el.querySelector("h2")!.getBoundingClientRect().top);
    expect(tall).toBeLessThan(size.height - 72);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const [c, d] = await Promise.all([cloud.boundingBox(), self.boundingBox()]);
  expect(d!.y).toBeGreaterThan(c!.y + c!.height);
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
  await expect(footer.getByRole("link", { name: /Licença MIT/ })).toBeVisible();
  await expect(footer.getByText("{{")).toHaveCount(0);
  await expect(footer.getByText("CNPJ")).toHaveCount(0);
  // Who makes it, small: the name alone.
  const maker = footer.getByRole("img", { name: "Yelvo" });
  await expect(maker).toHaveAttribute("src", "/brand/yelvo-wordmark-white.svg");
  expect((await maker.boundingBox())!.width).toBeLessThan(60);
});

test("the map: one island at a time, by chip or click, changing by itself until chosen, and a way to stop it", async ({ page }) => {
  await page.goto("/");
  const map = page.locator("#recursos");
  const pressed = map.locator("button[aria-pressed=true]");
  await map.scrollIntoViewIfNeeded();
  await expect(pressed).toHaveText("Contas");
  await expect(map.getByRole("heading", { name: "Contas", level: 3 })).toBeVisible();
  // It moves on by itself, about every five seconds.
  await expect(pressed).toHaveText("Cartões", { timeout: 9_000 });
  await map.getByRole("button", { name: "Reserva" }).click();
  await expect(pressed).toHaveText("Reserva");
  await expect(map.getByRole("heading", { name: "Reserva", level: 3 })).toBeVisible();
  // Choosing stops the change; the control gives it back.
  await page.waitForTimeout(6_000);
  await expect(pressed).toHaveText("Reserva");
  await map.getByRole("button", { name: "Retomar a troca automática" }).click();
  await expect(map.getByRole("button", { name: "Pausar a troca automática" })).toBeVisible();
  await expect(pressed).toHaveText("Investimentos", { timeout: 9_000 });
  // The islands are clickable too: the first drawing is the wide one.
  await map.getByRole("button", { name: "Pausar a troca automática" }).click();
  await map.locator(".map-svg[data-layout=wide] .isle").first().click();
  await expect(pressed).toHaveText("Contas");
});

test("the map shows the wide drawing on a desktop and the zigzag on a phone, never both", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".map-svg[data-layout=wide]")).toBeVisible();
  await expect(page.locator(".map-svg[data-layout=compact]")).toBeHidden();
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.locator(".map-svg[data-layout=wide]")).toBeHidden();
  await expect(page.locator(".map-svg[data-layout=compact]")).toBeVisible();
  expect(await noSideScroll(page)).toBe(0);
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

test.describe("the sound of day 31", () => {
  /** A browser with an autoplay policy of its own, every note started counted in `window.notes`, and the page already open. */
  const listen = async (playwright: typeof import("@playwright/test"), baseURL: string, policy: string) => {
    const browser = await playwright.chromium.launch({ executablePath: test.info().project.use.launchOptions?.executablePath, args: [`--autoplay-policy=${policy}`] });
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    await context.addCookies([{ name: "plannu_cookies", value: "1", url: baseURL }]);
    const page = await context.newPage();
    await page.addInitScript(() => {
      const counter = window as unknown as { notes: number };
      counter.notes = 0;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...when) {
        if (this.context.state === "running") counter.notes++;
        return start.apply(this, when);
      };
    });
    await page.goto("/");
    // `page.evaluate` and the locators count as a gesture of the person and would unlock the sound, so the page is read and moved without them.
    const devtools = await context.newCDPSession(page);
    const read = async <T>(expression: string): Promise<T> => (await devtools.send("Runtime.evaluate", { expression, userGesture: false, returnByValue: true })).result.value as T;
    const track = `document.querySelector("#mes .lp-pin")`;
    const top = await read<number>(`${track}.getBoundingClientRect().top + scrollY`);
    const height = await read<number>(`${track}.offsetHeight`);
    const go = (y: number) => read<void>(`scrollTo({ top: ${y}, behavior: "instant" })`);
    return {
      browser,
      page,
      sound: page.locator("[data-sound]"),
      read,
      notes: () => read<number>("notes"),
      middle: () => go(top + 500),
      lastDay: () => go(top + height - 900),
    };
  };
  const BLOCKED = "document-user-activation-required";
  // Five notes, each with its overtone.
  const ONCE = 10;

  for (const [name, policy, click] of [["after a click anywhere", BLOCKED, true], ["without a click, where the browser allows it", "no-user-gesture-required", false]] as const) {
    test(`plays ${name}, and again when the person comes back`, async ({ playwright, baseURL }) => {
      const { browser, page, sound, notes, middle, lastDay } = await listen(playwright as never, baseURL!, policy);
      if (click) await page.mouse.click(20, 450);
      await middle();
      await page.waitForTimeout(1_000);
      await lastDay();
      await expect.poll(notes, { timeout: 15_000 }).toBe(ONCE);
      await expect(sound).toContainText("Som ligado");
      await middle();
      await page.waitForTimeout(2_500);
      await lastDay();
      await expect.poll(notes, { timeout: 15_000 }).toBe(ONCE * 2);
      await browser.close();
    });
  }

  test("is silent before any click where the browser blocks it, and the switch says so and turns it on and off", async ({ playwright, baseURL }) => {
    const { browser, page, sound, read, notes, middle, lastDay } = await listen(playwright as never, baseURL!, BLOCKED);
    await lastDay();
    await expect.poll(() => read(`document.querySelectorAll(".lp-confetti").length`), { timeout: 15_000 }).toBe(1);
    await page.waitForTimeout(1_000);
    expect(await read(`document.querySelector("[data-sound]").textContent`)).toContain("Som desligado");
    expect(await notes()).toBe(0);
    await sound.click();
    await expect(sound).toContainText("Som ligado");
    await expect.poll(notes).toBe(ONCE);
    await sound.click();
    await expect(sound).toContainText("Som desligado");
    await middle();
    await page.waitForTimeout(2_500);
    await lastDay();
    await page.waitForTimeout(6_000);
    expect(await notes()).toBe(ONCE);
    await browser.close();
  });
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
      // Seen: laid out (the map draws two, one for each width) and not faded out by the director.
      const all = [...document.querySelectorAll<HTMLElement>("[data-yel]")].filter((el) => el.getClientRects().length && el.querySelector("[data-shown=false]") === null && el.dataset.shown !== "false");
      if (all[0]) log.push({ frame, x: new DOMMatrix(getComputedStyle(all[0]).transform).e, perch: all[0].closest<HTMLElement>("[data-perch]")?.dataset.perch ?? "map", count: all.length });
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

test("the keyboard reaches the menu, the chips of the map and the questions", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  const chip = page.locator("#recursos").getByRole("button", { name: "Agenda" });
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveAttribute("aria-pressed", "true");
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
  // The map stands still: the first island chosen, no automatic change to stop.
  await expect(page.locator("#recursos button[aria-pressed=true]")).toHaveText("Contas");
  await expect(page.locator("#recursos").getByRole("button", { name: /troca automática/ })).toHaveCount(0);
  await expect(page.locator("#mes").getByText("Corrida de aplicativo")).toBeVisible();
  await expect(page.locator("#organizar").getByText("Tudo resolvido")).toBeVisible();
  await expect(page.locator("#hospedar").getByText("bash plannu/infra/local/start.sh")).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test("there is one hero: a headline, one sentence and two buttons, and nothing to choose", async ({ page }) => {
  await page.goto("/?hero=b");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Organize suas finanças de graça, no seu servidor.");
  const hero = page.locator("section[aria-labelledby=hero-title]");
  await expect(hero.getByRole("link", { name: "Escolher como usar" })).toHaveAttribute("href", "#precos");
  await expect(hero.getByRole("link", { name: "Ver demo ao vivo" })).toHaveAttribute("href", "#demo");
  await expect(page.locator("[data-hero-switch]")).toHaveCount(0);
  // The top of the map already shows in the first screen.
  const top = await page.locator("#recursos").evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeLessThan(900 - 150);
});

test("the request for the coding agent is copied, and the guide it names is served", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const host = page.locator("#hospedar");
  await host.getByRole("button", { name: "Copiar pedido" }).click();
  await expect(host.getByRole("button", { name: "Pedido copiado" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Busque https:\/\/\S+\/agente\.md e siga/);
  const guide = await page.request.get("/agente.md");
  expect(guide.status()).toBe(200);
  expect(await guide.text()).toContain("# Instalar o Plannu");
});
