"use client";

import { memo, useEffect, useId, useMemo, useRef, type CSSProperties } from "react";
import { cx } from "@/lib/cx";
import { Hub } from "./Hub";
import { pathOf, project, roundedRect, routeOf, type Box } from "./iso";
import { alongRoute, routeLength, SLAB_TOP, viewBoxOf, type Layout } from "./layout";
import { ISLAND_IDS, ISLANDS, type IslandId } from "./map-content";
import { IslandObject } from "./objects";
import { MapYel } from "./MapYel";
import { usePrefersReducedMotion } from "./use-reduced-motion";
import { Decal, Solid, Unit } from "./solids";

const NAMES = Object.fromEntries(ISLANDS.map((island) => [island.id, island.name])) as Record<IslandId, string>;
/** Pixels per second of the dots on the routes. */
const SPEED = 60;
const ROUTE_Z = 0.03;

type Props = {
  layout: Layout;
  active: IslandId;
  onPick: (id: IslandId) => void;
  /** Grows by one when the island changes. */
  hops: number;
  yelShown: boolean;
  className?: string;
};

/** Faint lines of the floor, fading toward the edges. */
function Floor({ layout, fade, box }: { layout: Layout; fade: string; box: Box }) {
  const { u, kind } = layout;
  const step = kind === "wide" ? 1 : 1.5;
  const reach = kind === "wide" ? 20 : 18;
  const lines = (along: "x" | "y") => {
    const parts: string[] = [];
    for (let i = -reach; i <= reach; i += step) {
      const [a, b] = along === "x" ? [project([-reach, i, 0], u), project([reach, i, 0], u)] : [project([i, -reach, 0], u), project([i, reach, 0], u)];
      parts.push(`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
    }
    return parts.join("");
  };
  return (
    <g mask={`url(#${fade})`}>
      <rect x={box.x} y={box.y} width={box.width} height={box.height} className="floor-tint" />
      <path d={lines("x") + lines("y")} className="floor" />
    </g>
  );
}

const Island = memo(function Island({ id, layout, active, onPick }: { id: IslandId; layout: Layout; active: boolean; onPick: (id: IslandId) => void }) {
  const { u, plate, plateTop, nameSize } = layout;
  const [x, y] = layout.at[id];
  const [sx, sy] = project([x, y, 0], u);
  const outline = roundedRect(0, 0, plate * 2, plate * 2, 0.55);
  return (
    <g transform={`translate(${sx.toFixed(2)} ${sy.toFixed(2)})`} className="isle" data-active={active || undefined} onClick={() => onPick(id)}>
      <path d={pathOf(roundedRect(0.35, 0.35, plate * 2 + 0.3, plate * 2 + 0.3, 0.7).map(([px, py]) => project([px, py, 0], u)))} className="shadow" />
      <g className="isle-lift" style={{ "--lift": `${(-0.34 * u).toFixed(1)}px` } as CSSProperties}>
        <g className="plate">
          <Solid outline={outline} z0={0} z1={plateTop} />
        </g>
        <path d={pathOf(roundedRect(0, 0, plate * 2 - 0.4, plate * 2 - 0.4, 0.4).map(([px, py]) => project([px, py, plateTop], u)))} className="inset" />
        <IslandObject id={id} />
        <Decal plane="floor" origin={[0, 0, plateTop]}>
          <text x={0} y={plate - 0.42} textAnchor="middle" className="plate-name" style={{ fontSize: nameSize }}>
            {NAMES[id]}
          </text>
        </Decal>
      </g>
    </g>
  );
});

function Routes({ layout, active, still }: { layout: Layout; active: IslandId; still: boolean }) {
  const { u, route, lines } = layout;
  return (
    <g>
      {lines.map((points, i) => (
        <path key={i} d={routeOf(points, ROUTE_Z, u)} className="route" />
      ))}
      {ISLAND_IDS.map((id) => (
        <path key={id} d={routeOf(route[id], ROUTE_Z, u)} className="route-hot" data-on={id === active} />
      ))}
      {ISLAND_IDS.map((id, index) => {
        const seconds = (routeLength(route[id]) * u) / SPEED;
        const d = routeOf(route[id], ROUTE_Z, u);
        const on = id === active;
        const dots = on ? [0, 0.5] : [0];
        return dots.map((share) =>
          still ? (
            <circle key={`${id}-${share}`} r={on ? 4.5 : 3.5} cx={project([...alongRoute(route[id], 0.55 + share * 0.3), ROUTE_Z], u)[0]} cy={project([...alongRoute(route[id], 0.55 + share * 0.3), ROUTE_Z], u)[1]} className="dot" data-on={on} />
          ) : (
            <circle key={`${id}-${share}`} r={on ? 4.5 : 3.5} className="dot" data-on={on}>
              <animateMotion dur={`${seconds.toFixed(2)}s`} begin={`${(-(index * 0.7 + share * seconds)).toFixed(2)}s`} repeatCount="indefinite" path={d} />
            </circle>
          ),
        );
      })}
    </g>
  );
}

/** The scene: the floor, the routes, the seven islands around the slab, and Yel on it. Decorative: the section repeats everything in text. */
export function IsoMap({ layout, active, onPick, hops, yelShown, className }: Props) {
  const fade = useId().replaceAll(":", "");
  const svg = useRef<SVGSVGElement>(null);
  const still = usePrefersReducedMotion();
  const { u } = layout;
  const box = useMemo(() => viewBoxOf(layout), [layout]);
  const sums = Object.fromEntries(ISLAND_IDS.map((id) => [id, layout.at[id][0] + layout.at[id][1]])) as Record<IslandId, number>;
  const behind = ISLAND_IDS.filter((id) => sums[id] < -0.5);
  const before = ISLAND_IDS.filter((id) => sums[id] >= -0.5).sort((a, b) => sums[a] - sums[b]);
  const [yx, yy] = project([...layout.yel.at, SLAB_TOP], u);
  const [ax, ay] = project([layout.at[active][0], layout.at[active][1], 0], u);

  // The dots stop with the page: off screen and in a hidden tab.
  useEffect(() => {
    const el = svg.current;
    if (!el || still) return;
    let seen = false;
    const sync = () => (seen && !document.hidden ? el.unpauseAnimations() : el.pauseAnimations());
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      sync();
    });
    watch.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      watch.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [still]);

  const length = Math.hypot(ax, ay) || 1;
  const island = (id: IslandId) => <Island key={id} id={id} layout={layout} active={id === active} onPick={onPick} />;

  return (
    <svg ref={svg} viewBox={`${box.x.toFixed(1)} ${box.y.toFixed(1)} ${box.width.toFixed(1)} ${box.height.toFixed(1)}`} aria-hidden="true" focusable="false" className={cx("map-svg", className)} data-layout={layout.kind}>
      <defs>
        <radialGradient id={fade + "g"} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform={`translate(${box.x + box.width / 2} ${box.y + box.height / 2}) scale(${box.width / 2} ${box.height / 2})`}>
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={fade} maskUnits="userSpaceOnUse" x={box.x} y={box.y} width={box.width} height={box.height}>
          <rect x={box.x} y={box.y} width={box.width} height={box.height} fill={`url(#${fade}g)`} />
        </mask>
      </defs>
      <Unit value={u}>
        <Floor layout={layout} fade={fade} box={box} />
        <Routes layout={layout} active={active} still={still} />
        {behind.map(island)}
        <Hub layout={layout} />
        {before.map(island)}
        <MapYel x={yx} y={yy} px={layout.yel.px} toward={[ax / length, ay / length]} hops={hops} shown={yelShown} />
      </Unit>
    </svg>
  );
}
