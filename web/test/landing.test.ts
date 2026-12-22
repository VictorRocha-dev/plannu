import { afterEach, describe, expect, it, vi } from "vitest";
import { demoUrl, siteUrl, sourceUrl } from "@/config/public-links";
import { isPlaceholder, type LegalEntity } from "@/config/legal";
import * as content from "@/features/landing/content";
import { formatBRL } from "@/domain/money";
import { PLANS } from "@/features/billing/pricing";
import { chooseHero, DEFAULT_HERO } from "@/features/landing/hero/variants";
import { footerFacts } from "@/features/landing/footer-facts";
import { ctaFor } from "@/features/landing/links";
import { dayAt, DAYS, ENTRIES, monthAt, PARTS, START } from "@/features/landing/month-data";
import { softwareApplication } from "@/features/landing/structured-data";
import { linesOf, typedAt } from "@/features/landing/terminal";
import { MAX_ZOOM, SCREEN, WIDE, captionAt, chapterAt, screenOpacity, shotAt, transformOf, type Shot } from "@/features/landing/tour-camera";
import { foot, MAX_DT, standing, stroll, type Stroll } from "@/features/landing/yel/stroll";

afterEach(() => vi.unstubAllEnvs());

describe("links of the landing page", () => {
  it("keeps a button without destination while the address is missing", () => {
    expect(ctaFor(null)).toEqual({ kind: "soon" });
    expect(ctaFor("https://github.com/x/y")).toEqual({ kind: "link", href: "https://github.com/x/y" });
  });

  it("reads the source and demo addresses, ignoring empty or unsafe values", () => {
    vi.stubEnv("NEXT_PUBLIC_SOURCE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_DEMO_URL", "javascript:alert(1)");
    expect(sourceUrl()).toBeNull();
    expect(demoUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SOURCE_URL", " https://github.com/yelvo/plannu ");
    vi.stubEnv("NEXT_PUBLIC_DEMO_URL", "https://demo.plannu.app");
    expect(sourceUrl()).toBe("https://github.com/yelvo/plannu");
    expect(demoUrl()).toBe("https://demo.plannu.app/");
  });

  it("builds the site address without a trailing slash, falling back to AUTH_URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("AUTH_URL", "https://plannu.app/");
    expect(siteUrl()).toBe("https://plannu.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plannu.app");
    expect(siteUrl()).toBe("https://www.plannu.app");
  });
});

describe("the footer", () => {
  const entity: LegalEntity = { razaoSocial: "Empresa Exemplo LTDA", cnpj: "{{CNPJ}}", emailContato: "oi@exemplo.dev", emailEncarregado: "{{EMAIL_ENCARREGADO}}", endereco: "{{ENDERECO}}" };

  it("hides every value that is still a placeholder", () => {
    expect(footerFacts(entity).map((f) => f.label)).toEqual(["Razão social", "Contato"]);
    expect(footerFacts(entity).find((f) => f.label === "Contato")?.href).toBe("mailto:oi@exemplo.dev");
  });

  it("shows nothing when nothing is set, and everything when all is", () => {
    expect(footerFacts({ razaoSocial: "{{RAZAO_SOCIAL}}", cnpj: "{{CNPJ}}", emailContato: "{{EMAIL_CONTATO}}", emailEncarregado: "{{X}}", endereco: "{{ENDERECO}}" })).toEqual([]);
    expect(footerFacts({ ...entity, cnpj: "00.000.000/0001-00", endereco: "Rua A, 1" })).toHaveLength(4);
    expect(isPlaceholder("{{CNPJ}}")).toBe(true);
    expect(isPlaceholder("00.000.000/0001-00")).toBe(false);
  });
});

describe("what the page says", () => {
  const everything = JSON.stringify(content);

  it("never offers a free trial", () => {
    expect(everything).not.toMatch(/dias gr[aá]tis|teste gr[aá]tis|gr[aá]tis por/i);
  });

  it("shows the price the app charges, and says what each way costs", () => {
    expect(content.CLOUD_PRICE).toBe(formatBRL(PLANS.monthly.chargeCents));
    expect(content.FAQ.items[0].a).toContain(content.CLOUD_YEAR);
    expect(content.PRICES.self.price).toBe("Grátis");
    expect(content.PRICES.cloud.included.items).toEqual(content.PRICES.self.included.items);
  });

  it("explains the licence without promising what it does not say", () => {
    const text = content.COMMUNITY.licence.join(" ");
    expect(text).toMatch(/publica o c[óo]digo dessa vers[ãa]o/);
    expect(text).toMatch(/uso pr[óo]prio, n[ãa]o h[áa] nada a publicar/);
  });

  it("gives the clone address once the repository is public, and a placeholder before", () => {
    expect(content.hostSteps("https://github.com/yelvo/plannu")[0].commands[0]).toBe("git clone https://github.com/yelvo/plannu");
    expect(content.hostSteps(null)[0].commands[0]).toContain("<endereço do repositório>");
    expect(content.hostSteps(null)).toHaveLength(4);
  });

});

describe("structured data", () => {
  it("describes the application with both offers and the repository only when it exists", () => {
    const data = softwareApplication({ siteUrl: "https://plannu.app", sourceUrl: null, description: "d" });
    expect(data["@type"]).toBe("SoftwareApplication");
    expect(data.offers.map((o) => o.price)).toEqual(["0", "19.90", "199.00"]);
    expect("codeRepository" in data).toBe(false);
    expect(softwareApplication({ siteUrl: "https://plannu.app", sourceUrl: "https://github.com/x/y", description: "d" })).toMatchObject({ codeRepository: "https://github.com/x/y" });
  });
});

describe("the choice of hero", () => {
  it("follows the address, then what was chosen before, and ignores anything else", () => {
    expect(chooseHero("b", "c", false)).toBe("b");
    expect(chooseHero(undefined, "c", false)).toBe("c");
    expect(chooseHero(["b"], "x", false)).toBe(DEFAULT_HERO);
  });

  it("does not exist in production", () => {
    expect(chooseHero("b", "a", true)).toBe(DEFAULT_HERO);
  });
});

describe("the camera of the tour", () => {
  const near: Shot = { x: 200, y: 100, w: 800 };
  const other: Shot = { x: 600, y: 300, w: 760 };
  const chapters = [[near, other], [other, near]] as const;

  it("knows the chapter, and stays inside the first and the last", () => {
    expect(chapterAt(0, 4)).toEqual({ index: 0, t: 0 });
    expect(chapterAt(0.5, 4)).toEqual({ index: 2, t: 0 });
    expect(chapterAt(1, 4)).toEqual({ index: 3, t: 1 });
    expect(chapterAt(-1, 4).index).toBe(0);
  });

  it("is wide between two chapters, rests on both shots, and opens and ends the tour up close", () => {
    expect(shotAt(0.5, chapters)).toEqual(WIDE);
    expect(shotAt(0.36 / 2, chapters)).toEqual(near);
    expect(shotAt(0.72 / 2, chapters)).toEqual(other);
    expect(shotAt(0, chapters)).toEqual(near);
    expect(shotAt(1, chapters)).toEqual(near);
  });

  it("never jumps between two frames", () => {
    const shots = content.TOUR.chapters.map((c) => c.shots);
    let before = shotAt(0, shots);
    for (let i = 1; i <= 2000; i++) {
      const now = shotAt(i / 2000, shots);
      expect(Math.abs(now.x - before.x)).toBeLessThan(25);
      expect(Math.abs(now.y - before.y)).toBeLessThan(25);
      expect(Math.abs(now.w - before.w)).toBeLessThan(25);
      before = now;
    }
  });

  it("only films what is in the picture, never closer than it stays sharp", () => {
    for (const shot of content.TOUR.chapters.flatMap((c) => c.shots)) {
      expect(shot.x + shot.w).toBeLessThanOrEqual(SCREEN.width);
      expect(shot.y + (shot.w * SCREEN.height) / SCREEN.width).toBeLessThanOrEqual(SCREEN.height);
      expect(SCREEN.width / shot.w).toBeLessThanOrEqual(MAX_ZOOM * 1.1);
    }
  });

  it("writes the transform of a shot", () => {
    expect(transformOf(WIDE)).toBe("translate3d(0.000%, 0.000%, 0) scale(0.5000)");
    expect(transformOf({ x: 720, y: 450, w: 720 })).toBe("translate3d(-50.000%, -50.000%, 0) scale(1.0000)");
  });

  it("shows one text at a time, the first from the start and the last to the end", () => {
    expect(captionAt(0, 0, 4).opacity).toBe(1);
    expect(captionAt(1, 3, 4).opacity).toBe(1);
    for (let i = 0; i <= 400; i++) expect([0, 1, 2, 3].filter((c) => captionAt(i / 400, c, 4).opacity > 0).length).toBeLessThanOrEqual(1);
    expect([0, 1, 2, 3].map((c) => screenOpacity(0.6, c, 4))).toEqual([1, 1, 1, 0]);
  });
});

describe("how Yel walks", () => {
  const gait = { max: 100, accel: 260, cycle: 26 };
  const walk = (from: Stroll, target: number, seconds: number, dt = 1 / 60) => {
    const frames = [from];
    for (let t = 0; t < seconds; t += dt) frames.push(stroll(frames[frames.length - 1], target, dt, gait));
    return frames;
  };

  it("arrives, stops and turns back to the visitor", () => {
    const end = walk(standing(0), 300, 6).at(-1)!;
    expect(end).toMatchObject({ x: 300, v: 0 });
    expect(end.heading).toBeCloseTo(0);
  });

  it("never goes faster than his legs, however far the place is or late the frame", () => {
    const frames = walk(standing(0), 100_000, 3);
    frames.slice(1).forEach((f, i) => expect(Math.abs(f.x - frames[i].x)).toBeLessThanOrEqual(gait.max / 60 + 1e-6));
    expect(stroll({ x: 0, v: 100, heading: 1, phase: 0 }, 5000, 30, gait).x).toBeLessThanOrEqual(gait.max * MAX_DT + 1e-6);
  });

  it("turns before walking the other way", () => {
    const going = walk(standing(0), 300, 1.2).at(-1)!;
    expect(going.v).toBeGreaterThan(0);
    for (const f of walk(going, 0, 4)) if (f.v < -1) expect(f.heading).toBeLessThan(0);
  });

  it("keeps the foot on the ground where it landed", () => {
    // Half a step is a quarter of the cycle, so what the body gains the foot gives back.
    const onGround = [0.05, 0.2, 0.35, 0.45].map((phase) => phase * gait.cycle + (foot(phase).x * gait.cycle) / 4);
    onGround.forEach((at) => expect(at).toBeCloseTo(onGround[0]));
    expect(foot(0.25).lift).toBe(0);
    expect(foot(0.75).lift).toBeCloseTo(1);
  });
});

describe("the month that goes by", () => {
  it("adds up like the app: the balance moves by what came in and went out", () => {
    expect(monthAt(1).balance).toBe(START.balance);
    expect(monthAt(DAYS).balance).toBe(START.balance + ENTRIES.reduce((sum, e) => sum + e.cents, 0));
    expect(monthAt(6).reserve - monthAt(5).reserve).toBe(70_000);
  });

  it("is a healthy month: never in the red and every part inside its limit", () => {
    for (let day = 1; day <= DAYS; day++) expect(monthAt(day).balance).toBeGreaterThan(0);
    for (const part of monthAt(DAYS).parts) expect(part.used).toBeLessThan(part.limit);
    expect(ENTRIES.every((e) => !e.part || PARTS.some((p) => p.id === e.part))).toBe(true);
  });

  it("goes from the first to the last day, never backwards", () => {
    expect([dayAt(0), dayAt(1)]).toEqual([1, DAYS]);
    for (let i = 1; i <= 100; i++) expect(dayAt(i / 100)).toBeGreaterThanOrEqual(dayAt((i - 1) / 100));
  });
});

describe("the terminal", () => {
  const lines = linesOf(content.hostSteps("https://github.com/x/y"));

  it("types everything, in order", () => {
    expect(typedAt(0, lines).letters.every((n) => n === 0)).toBe(true);
    expect(typedAt(1, lines)).toEqual({ letters: lines.map((l) => l.text.length), step: 3, done: true });
    const { letters } = typedAt(0.5, lines);
    const typing = letters.findIndex((n, i) => n < lines[i].text.length);
    expect(letters.slice(typing + 1).every((n) => n === 0)).toBe(true);
  });
});
