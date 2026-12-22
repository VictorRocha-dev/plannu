import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SECTION_IDS } from "@/features/landing/content";
import { ISLANDS, MAP_COPY } from "@/features/landing/map/map-content";
import { IslandCard, IslandChips, IslandList } from "@/features/landing/map/MapPanel";
import { MapSection } from "@/features/landing/map/MapSection";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

describe("the map section", () => {
  const html = renderToStaticMarkup(createElement(MapSection));

  it("keeps the id the navigation points to and has a heading", () => {
    expect(html).toContain(`id="${SECTION_IDS.features}"`);
    expect(html).toMatch(/<h2 id="map-title" class="sr-only">/);
  });

  it("draws the map twice, one for wide and one for narrow screens, and hides both from assistive technology", () => {
    const maps = html.match(/<svg[^>]*class="map-svg[^"]*"[^>]*>/g) ?? [];
    expect(maps).toHaveLength(2);
    for (const map of maps) expect(map).toContain('aria-hidden="true"');
    expect(maps.map((m) => /data-layout="(\w+)"/.exec(m)?.[1])).toEqual(["wide", "compact"]);
  });

  it("names every island on its plate and says the same things in text", () => {
    for (const { name, facts } of ISLANDS) {
      expect(html).toContain(`>${name}</text>`);
      for (const fact of facts) expect(text(html)).toContain(text(fact));
    }
  });

  it("has a Yel on each drawing, and the first island chosen", () => {
    expect(html.match(/data-yel="map"/g)).toHaveLength(2);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg[^>]*>.*?<\/svg>)?<span class="truncate">Contas/);
  });
});

describe("the chips and the card", () => {
  it("are real buttons, one per island, with only the chosen one pressed", () => {
    const html = renderToStaticMarkup(createElement(IslandChips, { active: "reserva", onPick: () => {}, auto: true, onToggle: () => {}, canPlay: true }));
    expect(html.match(/<button/g)).toHaveLength(ISLANDS.length + 1);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg[^>]*>.*?<\/svg>)?<span class="truncate">Reserva/);
    expect(html).toContain(`aria-label="${MAP_COPY.pause}"`);
  });

  it("offer to resume when the change has stopped, and no control at all with reduced motion", () => {
    const stopped = renderToStaticMarkup(createElement(IslandChips, { active: "contas", onPick: () => {}, auto: false, onToggle: () => {}, canPlay: true }));
    expect(stopped).toContain(`aria-label="${MAP_COPY.resume}"`);
    const still = renderToStaticMarkup(createElement(IslandChips, { active: "contas", onPick: () => {}, auto: true, onToggle: () => {}, canPlay: false }));
    expect(still.match(/<button/g)).toHaveLength(ISLANDS.length);
  });

  it("show the name, the sentence and three facts with checks, announced only when the visitor chooses", () => {
    const island = ISLANDS[3];
    const automatic = renderToStaticMarkup(createElement(IslandCard, { island, polite: false }));
    const chosen = renderToStaticMarkup(createElement(IslandCard, { island, polite: true }));
    expect(automatic).toContain('aria-live="off"');
    expect(chosen).toContain('aria-live="polite"');
    expect(text(chosen)).toContain(island.name);
    expect(text(chosen)).toContain(island.text);
    expect(chosen.match(/<li/g)).toHaveLength(3);
  });

  it("list every island in text for whoever does not see the drawing", () => {
    const list = text(renderToStaticMarkup(createElement(IslandList)));
    for (const island of ISLANDS) expect(list).toContain(island.name);
  });
});
