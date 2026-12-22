import { cx } from "@/lib/cx";

const COLORS = ["bg-accent", "bg-support", "bg-line-strong"];
const COUNT = 26;

/** Fixed spread around the origin, so the server and the browser draw the same pieces. */
const PIECES = Array.from({ length: COUNT }, (_, i) => {
  const angle = (i / COUNT) * 2 * Math.PI;
  const reach = 90 + ((i * 37) % 80);
  return {
    color: COLORS[i % COLORS.length],
    style: {
      "--x": `${Math.round(Math.cos(angle) * reach * 1.5)}px`,
      "--y": `${Math.round(Math.sin(angle) * reach)}px`,
      "--turn": `${180 + ((i * 53) % 360)}deg`,
      animationDelay: `${(i % 5) * 35}ms`,
    } as React.CSSProperties,
  };
});

/** One short burst out of Yel. Not shown with reduced motion. `origin` places its center inside the nearest relative box. */
export function Confetti({ origin = "top-[150px] left-1/2 md:left-[110px]" }: { origin?: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl motion-reduce:hidden">
      <div className={cx("absolute", origin)}>
        {PIECES.map(({ color, style }, i) => (
          <span key={i} className={`yv-confetti absolute h-2.5 w-1.5 rounded-[2px] ${color}`} style={style} />
        ))}
      </div>
    </div>
  );
}
