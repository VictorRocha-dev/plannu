import { memo, useEffect, useRef, type CSSProperties } from "react";
import "./scene.css";

// Full-page background of every login page. Decorative: hidden from assistive tech, never receives the pointer.
// Three depths drift on their own (CSS) and lean slightly toward the pointer (two CSS variables, set from one rAF loop that
// sleeps as soon as the layers have settled). Everything stops when the tab is hidden and stays still for reduced motion.

type Piece = { kind: "bars" | "line" | "coin" | "coinQuiet"; x: string; y: string; w: number; dur: number; delay: number; dx?: number; dy?: number; r0?: number; r1?: number; wide?: boolean };

const style = (piece: Piece): CSSProperties =>
  ({
    "--x": piece.x,
    "--y": piece.y,
    "--w": `${piece.w}px`,
    "--dur": `${piece.dur}s`,
    "--delay": `${-piece.delay}s`,
    "--dx": `${piece.dx ?? 0}px`,
    "--dy": `${piece.dy ?? -18}px`,
    "--r0": `${piece.r0 ?? 0}deg`,
    "--r1": `${piece.r1 ?? 0}deg`,
  }) as CSSProperties;

const FAR: Piece[] = [
  { kind: "bars", x: "6%", y: "14%", w: 150, dur: 34, delay: 6, dy: -22, r0: -6, r1: -2, wide: true },
  { kind: "line", x: "70%", y: "10%", w: 230, dur: 38, delay: 14, dy: 16, dx: -14, wide: true },
  { kind: "coinQuiet", x: "88%", y: "56%", w: 80, dur: 30, delay: 3, dy: -20 },
  { kind: "coinQuiet", x: "3%", y: "70%", w: 70, dur: 36, delay: 20, dy: 18 },
  { kind: "bars", x: "58%", y: "76%", w: 130, dur: 40, delay: 9, dy: -16, r0: 4, r1: 7, wide: true },
];
const MID: Piece[] = [
  { kind: "line", x: "10%", y: "44%", w: 200, dur: 26, delay: 4, dy: -14, dx: 10, wide: true },
  { kind: "bars", x: "80%", y: "26%", w: 120, dur: 28, delay: 11, dy: 20, r0: 5, r1: 1 },
  { kind: "coinQuiet", x: "22%", y: "8%", w: 56, dur: 24, delay: 15, dy: 16 },
  { kind: "bars", x: "30%", y: "80%", w: 110, dur: 30, delay: 2, dy: -18, r0: -4, r1: -8 },
];
const NEAR: Piece[] = [
  { kind: "coin", x: "84%", y: "74%", w: 64, dur: 22, delay: 5, dy: -22, r0: -8, r1: 6 },
  { kind: "coin", x: "9%", y: "26%", w: 48, dur: 25, delay: 12, dy: 20, r0: 6, r1: -6 },
  { kind: "bars", x: "4%", y: "56%", w: 100, dur: 27, delay: 8, dy: -20, r0: -5, r1: -1 },
  { kind: "line", x: "76%", y: "84%", w: 170, dur: 29, delay: 1, dy: -12, dx: -12, wide: true },
];

function Shape({ kind }: { kind: Piece["kind"] }) {
  switch (kind) {
    case "bars":
      return (
        <svg viewBox="0 0 120 80" aria-hidden="true">
          {[22, 38, 30, 54, 70].map((height, index) => (
            <rect key={index} x={index * 24 + 2} y={80 - height} width="16" height={height} rx="4" className={index === 4 ? "bar hot" : "bar"} />
          ))}
        </svg>
      );
    case "line":
      return (
        <svg viewBox="0 0 200 80" aria-hidden="true">
          <polyline className="stroke" points="4,64 40,46 72,54 112,24 150,34 194,8" />
          <circle className="dot" cx="194" cy="8" r="5" />
          <circle className="dot" cx="112" cy="24" r="3.5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle className={kind === "coin" ? "coin" : "coin quiet"} cx="32" cy="32" r="30" />
          <circle className="coin-ring" cx="32" cy="32" r="19" />
        </svg>
      );
  }
}

const Layer = ({ name, pieces }: { name: "far" | "mid" | "near"; pieces: Piece[] }) => (
  <div className={`scn-layer ${name}`}>
    {pieces.map((piece, index) => (
      <div key={index} className={`item${piece.wide ? " wide" : ""}`} style={style(piece)}>
        <Shape kind={piece.kind} />
      </div>
    ))}
  </div>
);

export const Scene = memo(function Scene() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;

    const tick = () => {
      x += (tx - x) * 0.07;
      y += (ty - y) * 0.07;
      element.style.setProperty("--px", x.toFixed(4));
      element.style.setProperty("--py", y.toFixed(4));
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const onMove = (event: PointerEvent) => {
      if (reduced.matches || event.pointerType === "touch") return;
      tx = (event.clientX / window.innerWidth - 0.5) * 2;
      ty = (event.clientY / window.innerHeight - 0.5) * 2;
      wake();
    };
    const onVisibility = () => {
      element.dataset.paused = String(document.hidden);
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else wake();
    };

    onVisibility();
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div ref={root} className="scene" aria-hidden="true">
      <div className="scn-grid" />
      <svg className="trend" viewBox="0 0 1000 200" preserveAspectRatio="none">
        <defs>
          <linearGradient id="trend-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="stop-top" />
            <stop offset="1" className="stop-bottom" />
          </linearGradient>
        </defs>
        <path className="area" d="M0 168 C 90 150 150 160 230 128 S 380 110 470 96 S 640 108 720 70 S 900 40 1000 16 V 200 H 0 Z" />
        <path className="line" pathLength={1} d="M0 168 C 90 150 150 160 230 128 S 380 110 470 96 S 640 108 720 70 S 900 40 1000 16" />
      </svg>
      <Layer name="far" pieces={FAR} />
      <Layer name="mid" pieces={MID} />
      <Layer name="near" pieces={NEAR} />
    </div>
  );
});
