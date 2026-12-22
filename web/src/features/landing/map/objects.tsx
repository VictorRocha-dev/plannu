import type { ReactNode } from "react";
import { arc, circle } from "./iso";
import { PLATE_TOP as T } from "./layout";
import type { IslandId } from "./map-content";
import { Box, Decal, Face, Solid } from "./solids";

// One object per island, drawn in the world of the island: the middle of the plate is 0, 0 and its top is at height T. Each
// stands toward the back of the plate, so the name has the front. Only visible faces are listed, so the order is far to near.

function Bank() {
  const columns = [-0.85, -0.425, 0, 0.425, 0.85];
  const roof = T + 1.05;
  const rise = 0.42;
  return (
    <>
      <Box x0={-1.2} y0={-1} x1={1.2} y1={0.6} z0={T} z1={T + 0.1} />
      <Box x0={-0.95} y0={-0.85} x1={0.95} y1={0.05} z0={T + 0.1} z1={T + 0.9} mat="slate" />
      <Decal plane="front" origin={[0, 0.05, 0]}>
        <rect x={-0.2} y={T + 0.1} width={0.4} height={0.5} rx={0.04} className="d-navy" />
      </Decal>
      {columns.map((x) => (
        <Box key={x} x0={x - 0.08} y0={0.2} x1={x + 0.08} y1={0.36} z0={T + 0.1} z1={T + 0.9} />
      ))}
      <Box x0={-1.1} y0={-0.95} x1={1.1} y1={0.5} z0={T + 0.9} z1={roof} />
      <Face points={[[-1.1, -0.95, roof], [-1.1, 0.5, roof], [0, 0.5, roof + rise], [0, -0.95, roof + rise]]} />
      <Face points={[[1.1, -0.95, roof], [1.1, 0.5, roof], [0, 0.5, roof + rise], [0, -0.95, roof + rise]]} />
      <Face points={[[-1.1, 0.5, roof], [1.1, 0.5, roof], [0, 0.5, roof + rise]]} />
      <Decal plane="front" origin={[0, 0.5, 0]}>
        <circle cx={0} cy={roof + 0.16} r={0.1} className="d-orange" />
      </Decal>
    </>
  );
}

function Cards() {
  const top = T + 0.2;
  return (
    <>
      <Box x0={-0.9} y0={-1.05} x1={1.05} y1={0.15} z0={T} z1={T + 0.1} mat="navy" />
      <Box x0={-1.1} y0={-0.5} x1={0.85} y1={0.7} z0={T + 0.1} z1={top} />
      <Decal plane="floor" origin={[0, 0, top]}>
        <rect x={-1.1} y={-0.2} width={1.95} height={0.22} className="d-navy" />
        <rect x={-0.92} y={0.26} width={0.34} height={0.26} rx={0.06} className="d-orange" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={-0.35 + i * 0.28} y={0.4} width={0.18} height={0.06} rx={0.03} className="d-soft" />
        ))}
      </Decal>
    </>
  );
}

function Budget() {
  const r = 0.85;
  const middle = -0.4;
  const wedgeAt = [0.22, 0.22] as const;
  const body = [...arc(0, middle, r, 90, 360, 22), [0, middle] as const];
  const wedge = [[0, middle] as const, ...arc(0, middle, r, 0, 90, 10)];
  return (
    <>
      <Solid outline={body} z0={T} z1={T + 0.5} mat="navy" />
      <Solid outline={wedge} z0={T} z1={T + 0.66} mat="orange" at={wedgeAt} />
    </>
  );
}

function Safe() {
  return (
    <>
      <Box x0={-1} y0={-1.05} x1={1} y1={0.55} z0={T} z1={T + 0.12} mat="slate" />
      <Box x0={-0.9} y0={-0.95} x1={0.9} y1={0.45} z0={T + 0.12} z1={T + 1.6} mat="navy" />
      <Decal plane="front" origin={[0, 0.45, 0]}>
        <rect x={-0.72} y={T + 0.3} width={1.44} height={1.1} rx={0.09} className="d-door" />
        <circle cx={-0.14} cy={T + 0.85} r={0.3} className="d-dial" />
        <circle cx={-0.14} cy={T + 0.85} r={0.18} className="d-dial-inner" />
        <path d={`M-0.14 ${T + 0.85}L-0.14 ${T + 1.07}`} className="d-hand" />
        <rect x={0.42} y={T + 0.55} width={0.12} height={0.6} rx={0.05} className="d-orange" />
      </Decal>
    </>
  );
}

function Growth() {
  const bars = [
    { x: -1.05, h: 0.5, mat: "slate" },
    { x: -0.5, h: 0.85, mat: "slate" },
    { x: 0.05, h: 1.2, mat: "navy" },
    { x: 0.6, h: 1.65, mat: "orange" },
  ] as const;
  return (
    <>
      {bars.map(({ x, h, mat }) => (
        <Box key={x} x0={x} y0={-0.95} x1={x + 0.4} y1={-0.55} z0={T} z1={T + h} mat={mat} />
      ))}
      <Solid outline={circle(-0.55, 0.35, 0.42)} z0={T} z1={T + 0.1} />
      <Solid outline={circle(-0.55, 0.35, 0.42)} z0={T + 0.1} z1={T + 0.2} />
      <Decal plane="floor" origin={[-0.55, 0.35, T + 0.2]}>
        <circle r={0.27} className="d-coin" />
      </Decal>
    </>
  );
}

function Calendar() {
  const cells = Array.from({ length: 15 }, (_, i) => ({ col: i % 5, row: Math.floor(i / 5) }));
  return (
    <>
      <Box x0={-1.05} y0={-0.5} x1={1.05} y1={-0.2} z0={T} z1={T + 1.9} />
      {[-0.55, 0.55].map((x) => (
        <Solid key={x} outline={circle(x, -0.35, 0.07, 14)} z0={T + 1.75} z1={T + 2.15} mat="slate" />
      ))}
      <Decal plane="front" origin={[0, -0.2, 0]}>
        <rect x={-1.05} y={T + 1.4} width={2.1} height={0.5} className="d-navy" />
        {cells.map(({ col, row }) => (
          <rect key={`${col}-${row}`} x={-0.8 + col * 0.4} y={T + 0.22 + (2 - row) * 0.38} width={0.28} height={0.26} rx={0.05} className={col === 2 && row === 1 ? "d-orange" : "d-soft"} />
        ))}
      </Decal>
    </>
  );
}

function Sheets() {
  const top = T + 0.21;
  const bars = [0.4, 0.7, 0.5, 1];
  return (
    <>
      <Box x0={-1.1} y0={-1.25} x1={0.8} y1={0.65} z0={T} z1={T + 0.07} mat="slate" />
      <Box x0={-0.95} y0={-1.1} x1={0.95} y1={0.8} z0={T + 0.07} z1={T + 0.14} />
      <Box x0={-0.95} y0={-1.1} x1={0.95} y1={0.8} z0={T + 0.14} z1={top} />
      <Decal plane="floor" origin={[0, 0, top]}>
        <rect x={-0.72} y={-0.9} width={0.7} height={0.1} rx={0.05} className="d-navy" />
        <rect x={-0.72} y={-0.72} width={1.1} height={0.06} rx={0.03} className="d-soft" />
        <path d="M-0.72 0.58H0.72" className="d-hand" />
        {bars.map((h, i) => (
          <rect key={i} x={-0.66 + i * 0.36} y={0.58 - h * 0.85} width={0.24} height={h * 0.85} rx={0.03} className={i === 3 ? "d-orange" : "d-navy"} />
        ))}
      </Decal>
    </>
  );
}

const OBJECTS: Record<IslandId, () => ReactNode> = {
  contas: Bank,
  cartoes: Cards,
  orcamento: Budget,
  reserva: Safe,
  investimentos: Growth,
  agenda: Calendar,
  relatorios: Sheets,
};

/** The object of an island, in its own world. */
export function IslandObject({ id }: { id: IslandId }) {
  const Drawing = OBJECTS[id];
  return <Drawing />;
}
