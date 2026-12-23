import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { demoUrl, siteUrl, sourceUrl } from "@/config/public-links";
import { isPlaceholder, type LegalEntity } from "@/config/legal";
import * as content from "@/features/landing/content";
import { formatBRL } from "@/domain/money";
import { PLANS } from "@/features/billing/pricing";
import { footerFacts } from "@/features/landing/footer-facts";
import { ctaFor } from "@/features/landing/links";
import { dayAt, DAYS, ENTRIES, monthAt, PARTS, START } from "@/features/landing/month-data";
import { softwareApplication } from "@/features/landing/structured-data";
import { linesOf, typedAt } from "@/features/landing/terminal";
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
  const entity: LegalEntity = { razaoSocial: "Empresa Exemplo LTDA", cnpj: "{{CNPJ}}", emailContato: "oi@exemplo.dev", emailEncarregado: "{{EMAIL_ENCARREGADO}}", endereco: "{{ENDERECO}}", telefone: "{{TELEFONE}}" };

  it("hides every value that is still a placeholder", () => {
    expect(footerFacts(entity).map((f) => f.label)).toEqual(["Razão social", "Contato"]);
    expect(footerFacts(entity).find((f) => f.label === "Contato")?.href).toBe("mailto:oi@exemplo.dev");
  });

  it("shows nothing when nothing is set, and everything when all is", () => {
    expect(footerFacts({ razaoSocial: "{{RAZAO_SOCIAL}}", cnpj: "{{CNPJ}}", emailContato: "{{EMAIL_CONTATO}}", emailEncarregado: "{{X}}", endereco: "{{ENDERECO}}", telefone: "{{TELEFONE}}" })).toEqual([]);
    expect(footerFacts({ ...entity, telefone: "+55 11 90000-0000" }).at(-1)).toEqual({ label: "Telefone", value: "+55 11 90000-0000", href: "tel:+5511900000000" });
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
    expect(text).toContain("licença MIT");
    expect(text).toContain("manter o aviso de direitos autorais");
  });

  it("gives the clone address once the repository is public, and a placeholder before", () => {
    const clone = (cloneUrl: string | null) => content.hostSteps({ siteUrl: null, cloneUrl })[1].lines.at(-1)?.text;
    expect(clone("https://github.com/yelvo/plannu")).toBe("git clone https://github.com/yelvo/plannu");
    expect(clone(null)).toContain("<endereço do repositório>");
  });

  it("asks the agent for a guide that exists, with the commands the page shows", () => {
    expect(content.agentPrompt("https://example.com")).toContain("https://example.com/agente.md");
    const guide = readFileSync("public/agente.md", "utf8");
    const commands = content.hostSteps({ siteUrl: null, cloneUrl: "https://github.com/VictorRocha-dev/plannu" }).flatMap((s) => s.lines.filter((l) => l.kind === "command"));
    expect(commands).toHaveLength(3);
    for (const { text } of commands) expect(guide).toContain(text);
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
  const lines = linesOf(content.hostSteps({ siteUrl: null, cloneUrl: "https://github.com/x/y" }));

  it("types everything, in order", () => {
    expect(typedAt(0, lines).letters.every((n) => n === 0)).toBe(true);
    expect(typedAt(1, lines)).toEqual({ letters: lines.map((l) => l.text.length), step: 3, done: true });
    const { letters } = typedAt(0.5, lines);
    const typing = letters.findIndex((n, i) => n < lines[i].text.length);
    expect(letters.slice(typing + 1).every((n) => n === 0)).toBe(true);
  });
});
