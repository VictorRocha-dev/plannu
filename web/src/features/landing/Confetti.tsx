import type { CSSProperties } from "react";

// A burst of a few pieces in the brand colors, once. Each piece is a fixed fall worked out from its index, so there is no
// randomness (the server and the client draw the same), and only transform and opacity move.
const COLORS = ["var(--yv-accent)", "var(--yv-text)", "var(--yv-support)", "var(--yv-accent-hover)", "var(--yv-border-strong)"];
const COUNT = 18;

const piece = (i: number) => {
  const spread = (i / (COUNT - 1)) * 2 - 1;
  return {
    color: COLORS[i % COLORS.length],
    dx: spread * 150 - 70 + ((i * 37) % 23) - 11,
    rise: 70 + ((i * 53) % 61),
    fall: 40 + ((i * 29) % 37),
    spin: ((i * 71) % 540) - 270,
    delay: ((i * 13) % 7) * 0.04,
    wide: i % 3 === 0,
  };
};

/** Falls from where Yel stands: the origin is the top left of this box, so put it on him. */
export function Confetti({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`lp-confetti pointer-events-none absolute z-[6] ${className}`}>
      {Array.from({ length: COUNT }, (_, i) => {
        const p = piece(i);
        return (
          <i
            key={i}
            className="lp-piece"
            style={{ background: p.color, width: p.wide ? 12 : 7, height: p.wide ? 6 : 10, animationDelay: `${p.delay}s`, "--dx": `${p.dx}px`, "--rise": `${-p.rise}px`, "--fall": `${p.fall}px`, "--spin": `${p.spin}deg` } as CSSProperties}
          />
        );
      })}
    </span>
  );
}
