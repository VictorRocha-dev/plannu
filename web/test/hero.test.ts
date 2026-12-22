import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { spentOf } from "@/features/budget/parts";
import { HERO, MAIN_CTA, SECTION_IDS } from "@/features/landing/content";
import { BILL, ENTRIES, exampleBudget } from "@/features/landing/hero/hero-data";
import { Hero } from "@/features/landing/hero/Hero";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("the hero", () => {
  const html = renderToStaticMarkup(createElement(Hero));

  it("has one headline, one sentence and the two buttons", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(text(html)).toContain(HERO.title);
    expect(text(html)).toContain(HERO.lead);
    expect(html).toContain(`href="#${SECTION_IDS.prices}"`);
    expect(text(html)).toContain(MAIN_CTA);
    expect(html).toMatch(new RegExp(`<a href="#${SECTION_IDS.demo}"[^>]*>${HERO.demo}`));
  });

  it("keeps the pieces of the app out of the reading of the page", () => {
    // One group before the headline (the sides) and one after it (the two pieces below the buttons).
    expect(html.indexOf('aria-hidden="true"')).toBeLessThan(html.indexOf("<h1"));
    expect(html.lastIndexOf('aria-hidden="true"')).toBeGreaterThan(html.indexOf("</h1>"));
    expect(html).not.toMatch(/<img[^>]+src="[^"]*screens\//);
  });

  it("draws the pieces with the cards of the app, not with pictures", () => {
    for (const title of Object.values(HERO.pieces).filter((t) => t !== HERO.pieces.donut)) expect(html).toContain(title);
    expect(html).toContain("rounded-3xl");
    expect(html).toContain('role="progressbar"');
  });
});

describe("the data of the pieces", () => {
  it("is a healthy example month: every part inside its limit, the rest adding up", () => {
    const budget = exampleBudget();
    for (const part of budget.parts) {
      expect(part.over_cents).toBe(0);
      expect(part.left_cents).toBe(part.limit_cents - part.used_cents);
    }
    const planned = budget.parts.reduce((sum, p) => sum + p.limit_cents, 0) + budget.free.limit_cents;
    expect(planned).toBe(budget.total_cents);
    expect(budget.plan.parts.map((p) => p.amount_cents)).toEqual(budget.parts.map((p) => p.limit_cents));
    expect(Math.round((spentOf(budget) / budget.total_cents) * 100)).toBe(72);
    expect(budget.available_cents).toBe(budget.total_cents - spentOf(budget));
  });

  it("has entries with the signs of the app: income positive, expenses negative", () => {
    expect(ENTRIES.filter((e) => e.cents > 0).map((e) => e.id)).toEqual(["salary"]);
    expect(ENTRIES.every((e) => e.id === "salary" || e.cents < 0)).toBe(true);
  });

  it("has a bill that is more than the three purchases it shows", () => {
    expect(BILL.items.slice(0, 3).reduce((sum, i) => sum - i.cents, 0)).toBeLessThan(BILL.total);
  });
});
