import { describe, expect, it } from "vitest";
import { project } from "@/features/landing/map/iso";
import { alongRoute, LAYOUTS, routeLength, viewBoxOf, type Layout, type Point } from "@/features/landing/map/layout";
import { CYCLE_MS, ISLAND_IDS, ISLANDS, nextIsland } from "@/features/landing/map/map-content";

const layouts = Object.values(LAYOUTS);

/** The ground a plate (or the slab) covers: x and y ranges of the world. */
const ground = ([x, y]: Point, half: number) => ({ x0: x - half, x1: x + half, y0: y - half, y1: y + half });
const overlap = (a: ReturnType<typeof ground>, b: ReturnType<typeof ground>, gap = 0) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

describe("the content of the map", () => {
  it("has the seven parts of the app, each with a sentence and three facts", () => {
    expect(ISLANDS.map((i) => i.id)).toEqual([...ISLAND_IDS]);
    expect(ISLANDS.map((i) => i.name)).toEqual(["Contas", "Cartões", "Orçamento", "Reserva", "Investimentos", "Agenda", "Relatórios"]);
    for (const island of ISLANDS) {
      expect(island.text.length).toBeGreaterThan(10);
      expect(island.facts).toHaveLength(3);
      expect(new Set(island.facts).size).toBe(3);
    }
  });

  it("goes from one island to the next and back to the first", () => {
    expect(nextIsland("contas")).toBe("cartoes");
    expect(nextIsland("relatorios")).toBe("contas");
    expect(CYCLE_MS).toBeGreaterThanOrEqual(4000);
  });
});

describe("the arrangement of the islands", () => {
  it.each(layouts.map((l) => [l.kind, l] as const))("%s: every island has a place and a route, and none lies on another", (_kind, layout) => {
    const plates = ISLAND_IDS.map((id) => ground(layout.at[id], layout.plate));
    plates.forEach((plate, i) => {
      expect(overlap(plate, ground([0, 0], layout.base))).toBe(false);
      plates.slice(i + 1).forEach((other) => expect(overlap(plate, other)).toBe(false));
    });
    for (const id of ISLAND_IDS) expect(layout.route[id].length).toBeGreaterThanOrEqual(2);
  });

  it("wide: every stretch of every route follows an axis of the floor, and ends at the slab", () => {
    const layout = LAYOUTS.wide;
    for (const id of ISLAND_IDS) {
      const points = layout.route[id];
      points.slice(1).forEach(([x, y], i) => {
        const [px, py] = points[i];
        expect(Math.abs(x - px) < 1e-6 || Math.abs(y - py) < 1e-6).toBe(true);
      });
      const [x, y] = points[points.length - 1];
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeCloseTo(layout.base);
    }
  });

  it("compact: the branches follow the axes and meet the trunk, which runs down the diagonal to the corner of the slab", () => {
    const layout = LAYOUTS.compact;
    for (const id of ISLAND_IDS) {
      const points = layout.route[id];
      const branch = id === "relatorios" ? [] : points.slice(0, 2);
      if (branch.length) expect(Math.abs(branch[0][0] - branch[1][0]) < 1e-6 || Math.abs(branch[0][1] - branch[1][1]) < 1e-6).toBe(true);
      const [x, y] = points[points.length - 1];
      expect([x, y]).toEqual([layout.base, layout.base]);
      const [jx, jy] = points[points.length - 2];
      expect(jx).toBeCloseTo(jy);
    }
  });

  it("draws no stretch of dotted line twice", () => {
    for (const layout of layouts) {
      const length = layout.lines.reduce((sum, line) => sum + routeLength(line), 0);
      const longest = ISLAND_IDS.reduce((sum, id) => sum + routeLength(layout.route[id]), 0);
      expect(length).toBeLessThanOrEqual(longest + 1e-9);
    }
    const compact = LAYOUTS.compact;
    expect(compact.lines.reduce((sum, line) => sum + routeLength(line), 0)).toBeLessThan(ISLAND_IDS.reduce((sum, id) => sum + routeLength(compact.route[id]), 0) - 10);
  });

  it("starts each route at the edge of its plate", () => {
    for (const layout of layouts) {
      for (const id of ISLAND_IDS) {
        const [cx, cy] = layout.at[id];
        const [x, y] = layout.route[id][0];
        const reach = Math.max(Math.abs(x - cx), Math.abs(y - cy));
        expect(reach).toBeCloseTo(layout.plate);
      }
    }
  });
});

describe("the size of the drawing", () => {
  const fits = (layout: Layout, width: number) => (width / viewBoxOf(layout).width) * layout.u;

  it("holds every plate, the slab and Yel", () => {
    for (const layout of layouts) {
      const box = viewBoxOf(layout);
      const inside = ([x, y]: readonly [number, number]) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
      for (const id of ISLAND_IDS) {
        const [x, y] = layout.at[id];
        for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) expect(inside(project([x + dx * layout.plate, y + dy * layout.plate, 0], layout.u))).toBe(true);
      }
      expect(inside(project([...layout.yel.at, 0.75], layout.u))).toBe(true);
    }
  });

  it("keeps the names on the plates at 12 px or more, on the narrowest screen of each arrangement", () => {
    // Compact: a phone of 360 px, the drawing across all of it. Wide: the first width that shows it, 1024 px, with the margins of the page.
    expect(fits(LAYOUTS.compact, 360) * LAYOUTS.compact.nameSize).toBeGreaterThanOrEqual(11.9);
    expect(fits(LAYOUTS.wide, 1024 - 64) * LAYOUTS.wide.nameSize).toBeGreaterThanOrEqual(11.9);
  });

  it("is wide on wide screens and narrow on phones", () => {
    const wide = viewBoxOf(LAYOUTS.wide);
    const compact = viewBoxOf(LAYOUTS.compact);
    expect(wide.width / wide.height).toBeGreaterThan(1.4);
    expect(compact.width / compact.height).toBeLessThan(0.8);
  });
});

describe("the routes", () => {
  const route: Point[] = [[0, 0], [4, 0], [4, 3]];

  it("measure their length", () => {
    expect(routeLength(route)).toBe(7);
    expect(routeLength([[1, 1]])).toBe(0);
  });

  it("find the point a share of the way along", () => {
    expect(alongRoute(route, 0)).toEqual([0, 0]);
    expect(alongRoute(route, 4 / 7)).toEqual([4, 0]);
    expect(alongRoute(route, 1)).toEqual([4, 3]);
    const [x, y] = alongRoute(route, 0.5);
    expect(x).toBeCloseTo(3.5);
    expect(y).toBe(0);
    expect(alongRoute(route, 2)).toEqual([4, 3]);
  });
});
