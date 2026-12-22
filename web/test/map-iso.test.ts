import { describe, expect, it } from "vitest";
import { boundsOf, circle, extrude, normalOf, pathOf, planeTransform, project, rect, roundedRect, routeOf, toneOf, unproject, type V3 } from "@/features/landing/map/iso";

describe("the isometric projection", () => {
  it("keeps the floor axes at 30 degrees and lifts z straight up", () => {
    const [x, y] = project([1, 0, 0]);
    expect(Math.atan2(y, x) * (180 / Math.PI)).toBeCloseTo(30);
    const [lx, ly] = project([0, 1, 0]);
    expect(Math.atan2(ly, lx) * (180 / Math.PI)).toBeCloseTo(150);
    expect(project([2, 3, 4], 10)).toEqual([expect.closeTo(-8.66, 2), expect.closeTo(25 - 40, 2)]);
    expect(project([0, 0, 1])).toEqual([0, -1]);
  });

  it("gives every axis the same length, so the three faces of a cube agree", () => {
    const length = (v: V3) => Math.hypot(...project(v));
    expect(length([1, 0, 0])).toBeCloseTo(1);
    expect(length([0, 1, 0])).toBeCloseTo(1);
    expect(length([0, 0, 1])).toBeCloseTo(1);
  });

  it("goes back from the screen to the floor", () => {
    for (const point of [[0, 0], [3, -2], [-7, 5.5]] as const) {
      const [sx, sy] = project([point[0], point[1], 2], 40);
      const [x, y] = unproject([sx, sy], 40, 2);
      expect(x).toBeCloseTo(point[0]);
      expect(y).toBeCloseTo(point[1]);
    }
  });

  it("lays flat drawings on the planes of the world", () => {
    expect(planeTransform("floor", [0, 0, 0], 10)).toBe("matrix(8.66 5 -8.66 5 0 0)");
    expect(planeTransform("front", [0, 0, 1], 10)).toBe("matrix(8.66 5 0 -10 0 -10)");
    expect(planeTransform("side", [1, 0, 0], 10)).toBe("matrix(-8.66 5 0 -10 8.66 5)");
  });

  it("writes paths with short numbers", () => {
    expect(pathOf([[0, 0], [1.2345, 2], [3, 4.999]])).toBe("M0 0L1.23 2L3 5Z");
    expect(pathOf([[0, 0], [1, 1]], false)).toBe("M0 0L1 1");
    expect(routeOf([[0, 0], [2, 0]], 0, 10)).toBe("M0 0L17.32 10");
  });
});

describe("the light", () => {
  it("lights the top most, the left wall (facing down-left) next and the right wall least", () => {
    const top = toneOf([0, 0, 1]);
    const left = toneOf([0, 1, 0]);
    const right = toneOf([1, 0, 0]);
    expect(top).toBe(1);
    expect(left).toBeCloseTo(0.62);
    expect(top).toBeGreaterThan(left);
    expect(left).toBeGreaterThan(right);
    expect(right).toBeGreaterThanOrEqual(0.1);
  });

  it("turns the normal of a polygon toward the viewer", () => {
    expect(normalOf([[0, 0, 1], [1, 0, 1], [1, 1, 1]])).toEqual([0, 0, 1]);
    expect(normalOf([[0, 0, 1], [0, 1, 1], [1, 1, 1]])).toEqual([0, 0, 1]);
    expect(normalOf([[0, 1, 0], [1, 1, 0], [1, 1, 1]])).toEqual([0, 1, 0]);
  });
});

describe("extruding a shape of the floor", () => {
  it("shows two walls of a box, far to near, and the two edges where it turns away", () => {
    const box = extrude(rect(0, 0, 2, 2), 0, 1, 10);
    expect(box.sides).toHaveLength(2);
    expect(box.sides[0].depth).toBeLessThanOrEqual(box.sides[1].depth);
    expect(box.sides.map((s) => s.tone).sort()).toEqual([toneOf([1, 0, 0]), toneOf([0, 1, 0])].sort());
    expect(box.edges).toHaveLength(2);
  });

  it("shades a round corner in steps between the two walls", () => {
    const slab = extrude(roundedRect(0, 0, 4, 4, 1, 8), 0, 0.5, 10);
    const tones = slab.sides.map((s) => s.tone);
    expect(slab.sides.length).toBeGreaterThan(10);
    expect(Math.min(...tones)).toBeLessThan(0.3);
    expect(Math.max(...tones)).toBeGreaterThan(0.6);
    expect(slab.edges).toHaveLength(2);
  });

  it("makes a round outline that stays on its circle", () => {
    const ring = circle(1, 2, 3, 24);
    expect(ring).toHaveLength(24);
    for (const [x, y] of ring) expect(Math.hypot(x - 1, y - 2)).toBeCloseTo(3);
  });

  it("has the thickness it was given on the screen", () => {
    const [, topY] = project([0, 0, 1], 10);
    const [, floorY] = project([0, 0, 0], 10);
    expect(floorY - topY).toBe(10);
  });
});

describe("rounded rectangles", () => {
  it("never leave their box and clamp a radius that is too large", () => {
    for (const [x, y] of roundedRect(5, -3, 4, 2, 9, 6)) {
      expect(x).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(x).toBeLessThanOrEqual(7 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(-4 - 1e-9);
      expect(y).toBeLessThanOrEqual(-2 + 1e-9);
    }
  });

  it("measure a box on the screen", () => {
    const corners = rect(-1, -1, 1, 1).map(([x, y]) => project([x, y, 0], 10));
    const box = boundsOf(corners);
    expect(box.width).toBeCloseTo(34.64, 1);
    expect(box.height).toBeCloseTo(20, 1);
    expect(box.x).toBeCloseTo(-17.32, 1);
  });
});
