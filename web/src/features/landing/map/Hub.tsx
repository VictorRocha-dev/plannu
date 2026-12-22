import { memo, use, type ReactNode } from "react";
import { pathOf, project, roundedRect } from "./iso";
import { SLAB_TOP, type Layout } from "./layout";
import { MAP_COPY } from "./map-content";
import { Box, Decal, Solid, Unit } from "./solids";

// The slab in the middle: two tiers, and on the top three raised panels with a figure each (bars, a line, a donut). Yel stands on
// the fourth corner. Values are examples.

export const SLAB_BASE = 0.4;
const PANEL_TOP = 1.1;

type Figure = { f: number; text: boolean };

/** A quarter turn on the floor: what is drawn along x then climbs to the right of the screen, so a rising line looks like one. */
const CLIMBS = "matrix(0 -1 1 0 0 0)";

/** The bars of the month: a few isometric blocks, the last one the one that counts. */
function Bars({ f, text }: Figure) {
  const heights = [0.16, 0.27, 0.22, 0.36, 0.5];
  const y0 = text ? 0.66 : 0.05;
  return (
    <>
      {heights.map((h, i) => (
        <Box key={i} x0={(-0.9 + i * 0.42) * f} y0={y0 * f} x1={(-0.9 + i * 0.42 + 0.3) * f} y1={(y0 + 0.4) * f} z0={PANEL_TOP} z1={PANEL_TOP + h * f * 1.1} mat={i === heights.length - 1 ? "orange" : "navy"} />
      ))}
    </>
  );
}

/** Wealth over time: a line with its area, and a dot at the end. */
function Line({ f, text }: Figure) {
  const rise = [0.1, 0.22, 0.17, 0.36, 0.3, 0.5, 0.64];
  const bottom = text ? 1.05 : 0.5;
  const points = rise.map((h, i) => [(-0.95 + (i * 1.9) / 6) * f, (bottom - h * 0.95) * f] as const);
  const last = points[points.length - 1];
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join("");
  return (
    <Decal plane="floor" origin={[0, 0, PANEL_TOP]}>
      <g transform={CLIMBS}>
      <path d={`${line}L${last[0]} ${bottom * f}L${points[0][0]} ${bottom * f}Z`} className="d-area" />
      <path d={line} className="d-curve" style={{ strokeWidth: 0.07 * f }} />
      <circle cx={last[0]} cy={last[1]} r={0.09 * f} className="d-orange" />
      </g>
    </Decal>
  );
}

/** Where the money went: a ring in three parts. */
function Donut({ f, text }: Figure) {
  const r = 0.5 * f;
  const cy = (text ? 0.58 : 0.1) * f;
  const arcs = [
    { length: 50, offset: 0, className: "d-arc-navy" },
    { length: 26, offset: -52, className: "d-arc-orange" },
    { length: 20, offset: -80, className: "d-arc-soft" },
  ];
  return (
    <Decal plane="floor" origin={[0, 0, PANEL_TOP]}>
      <g transform={`translate(0 ${cy}) rotate(-90)`}>
        {arcs.map((arc) => (
          <circle key={arc.className} r={r} pathLength={100} strokeDasharray={`${arc.length} ${100 - arc.length}`} strokeDashoffset={arc.offset} className={arc.className} style={{ strokeWidth: 0.26 * f }} />
        ))}
      </g>
    </Decal>
  );
}

function Panel({ at, half, figure: Content, label, value, text, climbs = false }: { at: readonly [number, number]; half: number; figure: (props: Figure) => ReactNode; label: string; value: string; text: boolean; climbs?: boolean }) {
  const f = half / 1.26;
  return (
    <g>
      <Solid outline={roundedRect(0, 0, half * 2, half * 2, 0.3 * f)} z0={SLAB_TOP} z1={PANEL_TOP} at={at} />
      <>
        <Decal plane="floor" origin={[at[0], at[1], PANEL_TOP]}>
          {text ? (
            <g transform={climbs ? CLIMBS : undefined}>
              <text x={-half + 0.22} y={-half + 0.5} className="d-label" style={{ fontSize: 0.32 }}>
                {label}
              </text>
              <text x={-half + 0.22} y={-half + 0.98} className="d-value" style={{ fontSize: 0.44 }}>
                {value}
              </text>
            </g>
          ) : null}
        </Decal>
        <FigureAt at={at}>
          <Content f={f} text={text} />
        </FigureAt>
      </>
    </g>
  );
}

/** Moves a figure drawn around 0, 0 to the middle of its panel. 3D parts shift with the world, flat ones with the plane. */
function FigureAt({ at, children }: { at: readonly [number, number]; children: ReactNode }) {
  const u = use(Unit);
  const [x, y] = project([at[0], at[1], 0], u);
  return <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>{children}</g>;
}

export const Hub = memo(function Hub({ layout }: { layout: Layout }) {
  const { slab, base, text } = layout;
  const c = slab * 0.45;
  const half = slab * 0.36;
  const panels = MAP_COPY.panels;
  return (
    <g>
      <Solid outline={roundedRect(0, 0, base * 2, base * 2, 0.75)} z0={0} z1={SLAB_BASE} />
      <Solid outline={roundedRect(0, 0, slab * 2, slab * 2, 0.6)} z0={SLAB_BASE} z1={SLAB_TOP} />
      <path d={pathOf(roundedRect(0, 0, slab * 2 - 0.5, slab * 2 - 0.5, 0.45).map(([x, y]) => project([x, y, SLAB_TOP], layout.u)))} className="inset" />
      <Panel at={[-c, c]} half={half} figure={Bars} label={panels.balance.label} value={panels.balance.value} text={text} />
      <Panel at={[c, -c]} half={half} figure={Line} label={panels.wealth.label} value={panels.wealth.value} text={text} climbs />
      <Panel at={[c, c]} half={half} figure={Donut} label={panels.spending.label} value={panels.spending.value} text={text} />
    </g>
  );
});
