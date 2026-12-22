import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import manifest from "@/app/manifest";
import { GET as llmsRoute } from "@/app/llms.txt/route";
import { publicSiteUrl } from "@/config/public-links";
import * as content from "@/features/landing/content";
import { landingMetadata, LANDING_DESCRIPTION, LANDING_TITLE } from "@/features/landing/metadata";
import { breadcrumbs, landingGraph } from "@/features/landing/structured-data";
import { AI_CRAWLERS, DOCS_PAGES, PRIVATE_PATHS, PUBLIC_PATHS } from "@/features/seo/crawlers";
import { llmsTxt } from "@/features/seo/llms";

afterEach(() => vi.unstubAllEnvs());

const SITE = "https://plannu.app";
const withSite = () => vi.stubEnv("NEXT_PUBLIC_SITE_URL", `${SITE}/`);
const withoutSite = () => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

describe("the site address", () => {
  it("is read from NEXT_PUBLIC_SITE_URL only, without a trailing slash, and is null when empty or unsafe", () => {
    withSite();
    expect(publicSiteUrl()).toBe(SITE);
    withoutSite();
    vi.stubEnv("AUTH_URL", "https://app.example.com");
    expect(publicSiteUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "javascript:alert(1)");
    expect(publicSiteUrl()).toBeNull();
  });
});

describe("robots.txt", () => {
  it("lets every named crawler read the public pages and none of the app or the API, and points to the sitemap", () => {
    withSite();
    const { rules, sitemap: map } = robots();
    const groups = Array.isArray(rules) ? rules : [rules];
    expect(map).toBe(`${SITE}/sitemap.xml`);
    expect(groups.map((g) => g.userAgent)).toEqual(["*", ...AI_CRAWLERS.map((c) => c.agent)]);
    for (const group of groups) {
      expect(group.allow).toBe("/");
      expect(group.disallow).toEqual([...PRIVATE_PATHS]);
    }
  });

  it("keeps public and private paths apart", () => {
    for (const open of PUBLIC_PATHS.filter((p) => p !== "/")) expect(PRIVATE_PATHS.some((closed) => open.startsWith(closed))).toBe(false);
    expect(PRIVATE_PATHS).toContain("/api/");
    expect(PRIVATE_PATHS).toContain("/login");
  });

  it("asks to be left alone while the site address is not set", () => {
    withoutSite();
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});

describe("sitemap.xml", () => {
  it("lists the public pages with the site address, once", () => {
    withSite();
    expect(sitemap().map((e) => e.url)).toEqual([SITE, `${SITE}/docs`, ...DOCS_PAGES.map((slug) => `${SITE}/docs/${slug}`), `${SITE}/termos`, `${SITE}/privacidade`]);
  });

  it("is empty while the site address is not set", () => {
    withoutSite();
    expect(sitemap()).toEqual([]);
  });
});

describe("documentation pages", () => {
  it("are all in DOCS_PAGES (sitemap) and listed in the menu order of meta.json", () => {
    const dir = join(process.cwd(), "content/docs");
    const files = readdirSync(dir).filter((f) => f.endsWith(".mdx")).map((f) => f.replace(/\.mdx$/, "")).filter((f) => f !== "index");
    expect([...DOCS_PAGES].sort()).toEqual(files.sort());
    const menu = (JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")).pages as string[]).filter((p) => !p.startsWith("---") && p !== "index");
    expect(menu).toEqual([...DOCS_PAGES]);
  });
});

describe("web manifest", () => {
  it("names the product, the language and icons that exist on disk", () => {
    const data = manifest();
    expect(data).toMatchObject({ short_name: "Plannu", lang: "pt-BR", start_url: "/", display: "standalone" });
    for (const icon of data.icons ?? []) expect(statSync(join("public", icon.src)).size).toBeGreaterThan(500);
    expect(data.icons?.some((i) => i.purpose === "maskable")).toBe(true);
  });
});

describe("metadata of the public pages", () => {
  it("gives the landing page a title and description of search-result size, a canonical, Open Graph and an X card", () => {
    withSite();
    const meta = landingMetadata();
    expect(LANDING_TITLE.length).toBeLessThanOrEqual(60);
    expect(LANDING_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(meta.alternates?.canonical).toBe("/");
    expect(String(meta.metadataBase)).toBe(`${SITE}/`);
    expect(meta.robots).toMatchObject({ index: true, follow: true });
    expect(meta.openGraph).toMatchObject({ type: "website", locale: "pt_BR", siteName: "Plannu", title: LANDING_TITLE, url: "/" });
    const images = (meta.openGraph as { images: { url: string; width: number; height: number }[] }).images;
    expect(images[0]).toMatchObject({ url: "/brand/plannu-og.png", width: 1200, height: 630 });
    expect(images[1]).toMatchObject({ width: 1200, height: 1200 });
    for (const image of images) expect(statSync(join("public", image.url)).size).toBeLessThan(200 * 1024);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: LANDING_TITLE });
  });

  it.each([
    ["terms", () => import("@/app/termos/page"), "/termos", "Termos de uso · Plannu"],
    ["privacy", () => import("@/app/privacidade/page"), "/privacidade", "Política de privacidade · Plannu"],
  ])("gives the %s page its own canonical, description and card", async (_name, load, path, shown) => {
    // The page builds its metadata when the module loads, so the address has to be there first.
    withSite();
    vi.resetModules();
    const { metadata: meta } = await load();
    expect(meta.alternates?.canonical).toBe(path);
    expect(meta.robots).toMatchObject({ index: true, follow: true });
    expect(meta.description!.length).toBeLessThanOrEqual(200);
    expect(meta.openGraph).toMatchObject({ url: path, title: shown, description: meta.description });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: shown });
  });

  it("publishes no address and asks not to be indexed while the site address is not set", () => {
    withoutSite();
    const meta = landingMetadata();
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph).toBeUndefined();
    expect(meta.metadataBase).toBeUndefined();
  });

  it("keeps the app out of the index by default: the root layout says noindex and no private page turns it back on", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toMatch(/robots:\s*\{\s*index:\s*false/);
    const pages = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? pages(join(dir, name)) : name === "page.tsx" ? [join(dir, name)] : []));
    const open = new Set(["page.tsx", join("termos", "page.tsx"), join("privacidade", "page.tsx"), join("precos", "page.tsx")]);
    for (const file of pages("src/app")) {
      const relative = file.replace(/^src[\\/]app[\\/]/, "");
      if (open.has(relative)) continue;
      expect(readFileSync(file, "utf8"), relative).not.toMatch(/index:\s*true/);
    }
  });
});

describe("structured data", () => {
  const graph = () => landingGraph({ siteUrl: SITE, sourceUrl: "https://github.com/x/plannu", description: LANDING_DESCRIPTION });
  const typed = (type: string) => graph()["@graph"].find((node) => node["@type"] === type) as Record<string, unknown>;

  it("is valid JSON that survives a round trip, with no undefined hole", () => {
    const text = JSON.stringify(graph());
    expect(JSON.parse(text)).toEqual(graph() && JSON.parse(text));
    expect(text).not.toContain("undefined");
    expect(graph()["@context"]).toBe("https://schema.org");
  });

  it("declares the organization, the site, the application and the FAQ, tied together by address", () => {
    expect(graph()["@graph"].map((n) => n["@type"])).toEqual(["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);
    expect(typed("Organization")["@id"]).toBe(`${SITE}/#organization`);
    expect(typed("WebSite").publisher).toEqual({ "@id": `${SITE}/#organization` });
    expect(typed("SoftwareApplication")).toMatchObject({ url: SITE, license: "https://opensource.org/license/mit", isAccessibleForFree: true, codeRepository: "https://github.com/x/plannu" });
  });

  it("offers the free way and the paid one, with the price the app charges", () => {
    const offers = typed("SoftwareApplication").offers as { price: string; priceCurrency: string; priceSpecification?: { billingDuration: string } }[];
    expect(offers.map((o) => o.price)).toEqual(["0", "19.90", "199.00"]);
    expect(offers.every((o) => o.priceCurrency === "BRL")).toBe(true);
    expect(offers[1].priceSpecification?.billingDuration).toBe("P1M");
  });

  it("builds the FAQ from the questions the landing page shows", () => {
    const faq = typed("FAQPage").mainEntity as { name: string; acceptedAnswer: { text: string } }[];
    expect(faq.map((q) => q.name)).toEqual(content.FAQ.items.map((i) => i.q));
    expect(faq.map((q) => q.acceptedAnswer.text)).toEqual(content.FAQ.items.map((i) => i.a));
  });

  it("states no address before the site has one, and no repository before it is public", () => {
    const bare = landingGraph({ siteUrl: null, sourceUrl: null, description: "d" });
    const text = JSON.stringify(bare);
    expect(text).not.toMatch(/https?:\/\/(?!schema\.org|opensource\.org\/license\/mit)/);
    expect(text).not.toContain("codeRepository");
    expect(breadcrumbs(null, "Termos de uso", "/termos")).toBeNull();
  });

  it("writes the breadcrumb from the home to the page", () => {
    expect(breadcrumbs(SITE, "Termos de uso", "/termos")?.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Plannu", item: SITE },
      { "@type": "ListItem", position: 2, name: "Termos de uso", item: `${SITE}/termos` },
    ]);
  });
});

describe("llms.txt", () => {
  const links = { siteUrl: SITE, sourceUrl: null, demoUrl: null };

  it("follows the format: one H1, a summary quote, then sections with links", () => {
    const text = llmsTxt(links);
    expect(text.match(/^# /gm)).toHaveLength(1);
    expect(text.startsWith("# Plannu\n\n> ")).toBe(true);
    expect(text).toContain("## Preços");
    expect(text).toContain(`[Termos de uso](${SITE}/termos)`);
    expect(text).toContain(`[Documentação](${SITE}/docs)`);
    expect(text.endsWith("\n")).toBe(true);
  });

  it("states the licence and both prices as the app charges them, and every FAQ question", () => {
    const text = llmsTxt(links);
    expect(text).toContain("licença MIT");
    expect(text).toContain("R$ 19,90 por mês");
    expect(text).toMatch(/grátis/);
    for (const { q } of content.FAQ.items) expect(text).toContain(q);
  });

  it("never offers a trial and never claims a public repository or demo that does not exist", () => {
    const text = llmsTxt(links);
    expect(text).not.toMatch(/7 dias|teste gr[aá]tis|gr[aá]tis por/i);
    expect(text).toContain("O repositório ainda é privado");
    expect(text).not.toContain("Demonstração](");
    const open = llmsTxt({ ...links, sourceUrl: "https://github.com/x/plannu", demoUrl: "https://demo.plannu.app/" });
    expect(open).toContain("[Código-fonte](https://github.com/x/plannu)");
    expect(open).toContain("[Demonstração](https://demo.plannu.app/)");
    expect(open).not.toContain("ainda é privado");
  });

  it("uses relative links while the site has no address, and the route answers plain text", async () => {
    expect(llmsTxt({ ...links, siteUrl: null })).toContain("[Página inicial](/)");
    withSite();
    const response = llmsRoute();
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toContain(`[Página inicial](${SITE}/)`);
  });
});
