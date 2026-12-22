import { createContext, use, type ReactNode } from "react";
import { extrude, normalOf, pathOf, planeTransform, project, rect, toneOf, type Outline, type Plane, type V3 } from "./iso";

// The pieces the map is drawn with: a solid is a shape of the floor lifted to a height, a face is any flat polygon of the world and
// a decal is a flat drawing laid on a plane. Colors come from the material (map.css) and the tone of the face, never by hand.

/** Pixels of one world unit, for everything below. */
export const Unit = createContext(40);

export type Material = "paper" | "navy" | "orange" | "slate";

const shade = (tone: number) => `color-mix(in srgb, var(--lit) ${Math.round(tone * 100)}%, var(--shade))`;

/** A shape of the floor from `z0` to `z1`: walls, then the top, each lit by the one light of the map. */
export function Solid({ outline, z0, z1, mat = "paper", at = [0, 0] }: { outline: Outline; z0: number; z1: number; mat?: Material; at?: readonly [number, number] }) {
  const u = use(Unit);
  const moved = at[0] || at[1] ? outline.map(([x, y]) => [x + at[0], y + at[1]] as const) : outline;
  const { top, bottom, sides, edges } = extrude(moved, z0, z1, u);
  return (
    <g className={`iso iso-${mat}`}>
      <path d={bottom} className="iso-line" style={{ fill: shade(0.1) }} />
      {sides.map((side, i) => (
        <path key={i} d={side.path} className="iso-wall" style={{ fill: shade(side.tone), stroke: shade(side.tone) }} />
      ))}
      {edges.map((d, i) => (
        <path key={i} d={d} className="iso-line" />
      ))}
      <path d={top} className="iso-line" style={{ fill: shade(1) }} />
    </g>
  );
}

/** A box between two corners of the world. */
export function Box({ x0, y0, z0, x1, y1, z1, mat, at }: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; mat?: Material; at?: readonly [number, number] }) {
  return <Solid outline={rect(x0, y0, x1, y1)} z0={z0} z1={z1} mat={mat} at={at} />;
}

/** A flat polygon of the world (a roof, a gable), lit by its own normal. */
export function Face({ points, mat = "paper", at = [0, 0] }: { points: readonly V3[]; mat?: Material; at?: readonly [number, number] }) {
  const u = use(Unit);
  const moved = points.map(([x, y, z]) => [x + at[0], y + at[1], z] as const);
  return (
    <g className={`iso iso-${mat}`}>
      <path d={pathOf(moved.map((p) => project(p, u)))} className="iso-line" style={{ fill: shade(toneOf(normalOf(moved))) }} />
    </g>
  );
}

/** A flat drawing laid on a plane: floor (x, y), front (x, up) or side (y, up). `origin` is where the drawing's own 0, 0 lands. */
export function Decal({ plane, origin, children, className }: { plane: Plane; origin: V3; children: ReactNode; className?: string }) {
  const u = use(Unit);
  return (
    <g transform={planeTransform(plane, origin, u)} className={className}>
      {children}
    </g>
  );
}
