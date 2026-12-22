import type { CSSProperties } from "react";
import { SOURCES } from "./statement";

// The dotted ways between the columns, drawn in pixels: the links are a fixed 56 px wide and as tall as the cards (organize.css),
// and the three file cards share the height equally (OrganizeFiles), so their middles are known.
const WIDTH = 56;
const HEIGHT = 392;
const GAP = 12;
const MIDDLE = HEIGHT / 2;
const CARD = (HEIGHT - GAP * (SOURCES.length - 1)) / SOURCES.length;
const ways = SOURCES.map((_, i) => {
  const y = CARD / 2 + i * (CARD + GAP);
  return `M0 ${y} C${WIDTH / 2} ${y} ${WIDTH / 2} ${MIDDLE} ${WIDTH} ${MIDDLE}`;
});
const STRAIGHT = `M0 ${MIDDLE} L${WIDTH} ${MIDDLE}`;

function Dot({ way, delay, duration }: { way: string; delay: number; duration: number }) {
  return <span aria-hidden="true" className="lp-dot" style={{ offsetPath: `path("${way}")`, animationDelay: `${delay}s`, animationDuration: `${duration}s` } as CSSProperties} />;
}

/** From the files to the work: two dots leave each card while the files are open. */
export function FilesLink({ moving }: { moving: boolean }) {
  return (
    <div className="lp-link" aria-hidden="true">
      <svg width={WIDTH} height={HEIGHT} className="absolute inset-0 overflow-visible">
        {ways.map((d) => (
          <path key={d} d={d} className="lp-way" />
        ))}
      </svg>
      {moving ? ways.flatMap((d, i) => [0, 1].map((j) => <Dot key={`${i}-${j}`} way={d} delay={0.15 + i * 0.22 + j * 0.95} duration={1.3} />)) : null}
    </div>
  );
}

/** From the work to the result: the new entries cross over one after the other. */
export function ResultLink({ moving }: { moving: boolean }) {
  return (
    <div className="lp-link" aria-hidden="true">
      <svg width={WIDTH} height={HEIGHT} className="absolute inset-0 overflow-visible">
        <path d={STRAIGHT} className="lp-way" />
      </svg>
      {moving ? [0, 1, 2].map((i) => <Dot key={i} way={STRAIGHT} delay={0.3 + i * 0.55} duration={0.9} />) : null}
    </div>
  );
}
