// Isometric projection for the map of the landing page, apart from React so it can be tested. The world has x going right and
// down the screen, y going left and down, and z going up; one world unit is `u` pixels along either floor axis (30 degrees from
// the horizontal). Everything the map draws comes out of these functions, so the lines, the light and the thickness agree.

export type V3 = readonly [number, number, number];
export type P2 = readonly [number, number];

const COS = Math.cos(Math.PI / 6);
const SIN = Math.sin(Math.PI / 6);

export function project([x, y, z]: V3, u = 1): P2 {
  return [(x - y) * COS * u, (x + y) * SIN * u - z * u];
}

/** The point of the floor (at height `z`) that lands on a place of the screen. */
export function unproject([sx, sy]: P2, u = 1, z = 0): readonly [number, number] {
  const across = sx / (COS * u);
  const down = (sy + z * u) / (SIN * u);
  return [(across + down) / 2, (down - across) / 2];
}

const n2 = (value: number) => (Math.round(value * 100) / 100).toString();

/** `M x y L x y ... Z` */
export function pathOf(points: readonly P2[], close = true): string {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${n2(x)} ${n2(y)}`).join("") + (close ? "Z" : "");
}

/** A transform that lays a flat drawing on a plane of the world: write it in the units of the plane, 1 = one world unit. */
export type Plane = "floor" | "front" | "side";
export function planeTransform(plane: Plane, origin: V3, u: number): string {
  const [ox, oy] = project(origin, u);
  const a = COS * u;
  const b = SIN * u;
  // floor: (x, y); front (the face looking down-left): (x, up); side (looking down-right): (y, up).
  const matrix = plane === "floor" ? [a, b, -a, b] : plane === "front" ? [a, b, 0, -u] : [-a, b, 0, -u];
  return `matrix(${matrix.map(n2).join(" ")} ${n2(ox)} ${n2(oy)})`;
}

const unit = ([x, y, z]: V3): V3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};
const LIGHT = unit([-0.1, 0.6, 0.8]);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How lit a face is, from 0 (the darkest) to 1 (facing the light): the same light for everything on the map. */
export function toneOf(normal: V3): number {
  const top = dot(LIGHT, [0, 0, 1]);
  const left = dot(LIGHT, [0, 1, 0]);
  const t = 0.62 + ((dot(LIGHT, unit(normal)) - left) / (top - left)) * 0.38;
  return Math.min(1, Math.max(0.1, t));
}

/** The unit normal of a flat polygon, turned toward the viewer. */
export function normalOf(points: readonly V3[]): V3 {
  const [a, b, c] = points;
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  return dot(n, [1, 1, 1]) < 0 ? [0 - n[0], 0 - n[1], 0 - n[2]] : n;
}

export type Outline = readonly (readonly [number, number])[];

/** A rectangle with round corners, as points of the floor, going around in the direction of growing angle. */
export function roundedRect(cx: number, cy: number, width: number, depth: number, radius: number, steps = 7): Outline {
  const r = Math.min(radius, width / 2, depth / 2);
  const corners: [number, number, number][] = [
    [cx + width / 2 - r, cy - depth / 2 + r, -90],
    [cx + width / 2 - r, cy + depth / 2 - r, 0],
    [cx - width / 2 + r, cy + depth / 2 - r, 90],
    [cx - width / 2 + r, cy - depth / 2 + r, 180],
  ];
  return corners.flatMap(([x, y, from]) => arc(x, y, r, from, from + 90, steps));
}

/** Points of an arc of a circle of the floor, angles in degrees (0 = +x, 90 = +y). Both ends are included. */
export function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
}

export const circle = (cx: number, cy: number, r: number, steps = 40): Outline => arc(cx, cy, r, 0, 360, steps).slice(0, -1);
export const rect = (x0: number, y0: number, x1: number, y1: number): Outline => [[x1, y0], [x1, y1], [x0, y1], [x0, y0]];

export type Side = { path: string; tone: number; depth: number; index: number };
export type Extrusion = { top: string; bottom: string; sides: Side[]; /** Edges of the silhouette, where the visible sides turn away. */ edges: string[] };

/**
 * A shape of the floor lifted from `z0` to `z1`. The outline must go around in the direction of growing angle (as `roundedRect`
 * and `circle` do). Each visible wall piece comes with its own tone, so round corners shade smoothly; the pieces are sorted far
 * to near.
 */
export function extrude(outline: Outline, z0: number, z1: number, u: number): Extrusion {
  const count = outline.length;
  const at = (index: number) => outline[(index + count) % count];
  const visible = (index: number) => {
    const [x, y] = at(index);
    const [nx, ny] = at(index + 1);
    return ny - y - (nx - x) > 1e-9;
  };
  const sides: Side[] = [];
  const edges: string[] = [];
  outline.forEach(([x, y], i) => {
    const [nx, ny] = at(i + 1);
    if (visible(i)) {
      const normal: V3 = [ny - y, -(nx - x), 0];
      sides.push({
        path: pathOf([project([x, y, z1], u), project([nx, ny, z1], u), project([nx, ny, z0], u), project([x, y, z0], u)]),
        tone: toneOf(normal),
        // Rounded so that two pieces equally far never swap places between the server and the browser.
        depth: Math.round((x + y + nx + ny) * 1e6) / 1e6,
        index: i,
      });
    }
    if (visible(i) !== visible(i - 1)) edges.push(pathOf([project([x, y, z1], u), project([x, y, z0], u)], false));
  });
  sides.sort((a, b) => a.depth - b.depth || a.index - b.index);
  return {
    top: pathOf(outline.map(([x, y]) => project([x, y, z1], u))),
    bottom: pathOf(outline.map(([x, y]) => project([x, y, z0], u))),
    sides,
    edges,
  };
}

export type Box = { x: number; y: number; width: number; height: number };

/** The rectangle of the screen that holds every point. */
export function boundsOf(points: readonly P2[]): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Points along a polyline of the world, projected and joined. */
export const routeOf = (points: readonly (readonly [number, number])[], z: number, u: number) => pathOf(points.map(([x, y]) => project([x, y, z], u)), false);
