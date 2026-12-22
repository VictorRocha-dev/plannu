import { boundsOf, project, unproject, type Box, type P2 } from "./iso";
import { ISLAND_IDS, type IslandId } from "./map-content";

// Where everything of the map stands, in the units of the world (see iso.ts). Two arrangements of the same seven islands: a ring
// around the slab, for wide screens, and a zigzag down the page, for phones and tablets. On the ring every route follows an axis of
// the floor. On the zigzag the branches do, and they meet a trunk along the diagonal of the floor (x = y), which is the vertical of the
// screen: the only way to keep two columns of islands, with their names at 12 px, inside a phone.

export type Point = readonly [number, number];
export type LayoutKind = "wide" | "compact";

export type Layout = {
  kind: LayoutKind;
  /** Pixels of one world unit. */
  u: number;
  /** Half the side of the top of the slab, and of its lower tier. */
  slab: number;
  base: number;
  /** Half the side of an island's plate. */
  plate: number;
  /** Height of the top of the plate over the floor. */
  plateTop: number;
  /** Size of the name written on the plate, in world units: 12 px or more where it is shown. */
  nameSize: number;
  yel: { at: Point; px: number };
  /** Empty room above the drawing, in world units: where the card of the chosen island sits on wide screens. */
  headroom: number;
  /** Room around the drawing, in world units. */
  margin: number;
  at: Record<IslandId, Point>;
  /** From the edge of the plate to the edge of the slab. */
  route: Record<IslandId, readonly Point[]>;
  /** What is drawn on the floor: the routes, or on the zigzag the branches and the trunk they share, so no dotted line is drawn twice. */
  lines: readonly (readonly Point[])[];
  /** The panels on the slab carry text and figures; on phones they only carry the figures. */
  text: boolean;
};

/** How tall the objects on the plates get, from the floor. */
export const OBJECT_TOP = 2.2;
/** Half the side of the ground the objects take on a plate. */
const OBJECT_REACH = 1.3;

export const PLATE_TOP = 0.36;
/** Height of the top of the slab, where Yel stands. */
export const SLAB_TOP = 0.75;

const allRoutes = (route: Layout["route"]) => ISLAND_IDS.map((id) => route[id]);

function wide(): Layout {
  const a = 7.8;
  const b = 7;
  const plate = 1.75;
  const slab = 3.5;
  const base = 3.85;
  const gate = 2.9;
  const route: Layout["route"] = {
    contas: [[-a + plate, 0], [-base, 0]],
    cartoes: [[0, -a + plate], [0, -base]],
    orcamento: [[b, -b + plate], [b, -gate], [base, -gate]],
    reserva: [[a - plate, 0], [base, 0]],
    investimentos: [[b, b - plate], [b, gate], [base, gate]],
    agenda: [[0, a - plate], [0, base]],
    relatorios: [[-b, b - plate], [-b, gate], [-base, gate]],
  };
  return {
    kind: "wide",
    u: 40,
    slab,
    base,
    plate,
    plateTop: PLATE_TOP,
    nameSize: 0.4,
    yel: { at: [-1.7, -1.7], px: 140 },
    headroom: 2.4,
    margin: 0.6,
    at: { contas: [-a, 0], cartoes: [0, -a], orcamento: [b, -b], reserva: [a, 0], investimentos: [b, b], agenda: [0, a], relatorios: [-b, b] },
    route,
    lines: allRoutes(route),
    text: true,
  };
}

function compact(): Layout {
  const u = 24;
  const plate = 1.9;
  const slab = 2.55;
  const base = 2.9;
  const column = 3.55;
  const left = [5.5, 10.7, 15.9];
  const right = [8.1, 13.3, 18.5];
  const last = 22.4;
  const place = (sx: number, sy: number): Point => unproject([sx * u, sy * u], u, 0);
  const at = {
    contas: place(-column, left[0]),
    cartoes: place(column, right[0]),
    orcamento: place(-column, left[1]),
    reserva: place(column, right[1]),
    investimentos: place(-column, left[2]),
    agenda: place(column, right[2]),
    relatorios: place(0, last),
  } satisfies Record<IslandId, Point>;
  // Every branch meets the spine, the line x = y that runs down the middle of the screen, and goes up it to the slab.
  const corner: Point = [base, base];
  const branch = (id: IslandId): Point[] => {
    const [x, y] = at[id];
    if (id === "relatorios") return [[x - plate, y - plate]];
    return x < y ? [[x + plate, y], [y, y]] : [[x - plate, y], [y, y]];
  };
  const route = Object.fromEntries(ISLAND_IDS.map((id) => [id, [...branch(id), corner]])) as unknown as Layout["route"];
  const lines = ISLAND_IDS.map((id) => (id === "relatorios" ? route[id] : branch(id)));
  return {
    kind: "compact",
    u,
    slab,
    base,
    plate,
    plateTop: PLATE_TOP,
    nameSize: 0.5,
    yel: { at: [-1, -1], px: 104 },
    headroom: 0,
    margin: 0.35,
    at,
    route,
    lines,
    text: false,
  };
}

export const LAYOUTS: Record<LayoutKind, Layout> = { wide: wide(), compact: compact() };

/** The rectangle of the screen the whole scene needs, relative to the middle of the slab, with a margin. */
export function viewBoxOf(layout: Layout): Box {
  const { u, plate, slab, base, yel } = layout;
  const corners = (x: number, y: number, half: number, z: number): P2[] =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([dx, dy]) => project([x + dx * half, y + dy * half, z], u));
  const points: P2[] = [...corners(0, 0, base, 0), ...corners(0, 0, slab, 1.3)];
  for (const id of ISLAND_IDS) {
    const [x, y] = layout.at[id];
    points.push(...corners(x, y, plate, 0), ...corners(x, y, OBJECT_REACH, OBJECT_TOP));
  }
  const [yx, yy] = project([...yel.at, SLAB_TOP], u);
  points.push([yx - yel.px * 0.45, yy - yel.px - 14], [yx + yel.px * 0.45, yy]);
  const box = boundsOf(points);
  const margin = u * layout.margin;
  const room = layout.headroom * u;
  return { x: box.x - margin, y: box.y - margin - room, width: box.width + margin * 2, height: box.height + margin * 2 + room };
}

/** The length of a route in world units. */
export const routeLength = (points: readonly Point[]): number => points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);

/** The point a share (0 to 1) of the way along a route. */
export function alongRoute(points: readonly Point[], share: number): Point {
  let left = routeLength(points) * Math.min(1, Math.max(0, share));
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (left <= length || i === points.length - 1) {
      const t = length ? Math.min(1, left / length) : 0;
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    }
    left -= length;
  }
  return points[0];
}
