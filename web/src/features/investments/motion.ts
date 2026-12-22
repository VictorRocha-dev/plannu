import { useEffect, useRef, useState } from "react";

// The motion of Início: one entrance (the numbers count, the line draws, the ring sweeps), then only when a value really changes.

/** Length of the entrance; every tween of the page shares it so they land together. */
export const MOTION_MS = 850;

/** Ease-out cubic: fast at first, settling softly. */
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** The CSS form of the same curve, for the Web Animations API. */
const EASE_OUT_CSS = "cubic-bezier(0.33, 1, 0.68, 1)";

const prefersStill = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A number that travels to `target`: from zero on the first render, then from where it is to each new target.
 * Re-renders with the same target do nothing, so a refresh elsewhere on the page never replays it. Whole cents.
 */
export function useTween(target: number, duration = MOTION_MS) {
  const [shown, setShown] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const still = prefersStill();
    let startedAt = 0;
    const step = (now: number) => {
      startedAt ||= now;
      const t = still ? 1 : Math.min(1, (now - startedAt) / duration);
      const value = t === 1 ? target : Math.round(from + (target - from) * easeOut(t));
      current.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return shown;
}

/** Progress of a one-time entrance, from 0 to 1, after `delay`. Already 1 for people who prefer less motion. */
export function useEntrance(duration = MOTION_MS, delay = 0) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const still = prefersStill();
    let startedAt = 0;
    const step = (now: number) => {
      startedAt ||= now;
      const t = still ? 1 : Math.min(1, Math.max(0, (now - startedAt - delay) / duration));
      setProgress(easeOut(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [duration, delay]);
  return progress;
}

/**
 * Draws an SVG path in from its start, then fades in what goes with it (the area under a line), each time `key` changes:
 * on entering, and when the range or the series changes. Put `pathLength={1}` on the stroke.
 */
export function useDrawIn(key: string, ready: boolean) {
  const strokeRef = useRef<SVGPathElement>(null);
  const areaRef = useRef<SVGGElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ready || prefersStill()) return;
    const line = strokeRef.current?.animate([{ strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDasharray: "1 1", strokeDashoffset: 0 }], { duration: MOTION_MS, easing: EASE_OUT_CSS });
    const fill = areaRef.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: MOTION_MS + 250, easing: "ease-out" });
    // The end dot lands when the line reaches it.
    // `scale`, not `transform`: the dot is centred with the `translate` property, which a transform would double.
    const end = dotRef.current?.animate([{ opacity: 0, scale: "0.4" }, { opacity: 0, offset: 0.7, scale: "0.4" }, { opacity: 1, scale: "1" }], {
      duration: MOTION_MS + 150,
      easing: EASE_OUT_CSS,
    });
    return () => {
      line?.cancel();
      fill?.cancel();
      end?.cancel();
    };
  }, [key, ready]);
  return { strokeRef, areaRef, dotRef };
}

/**
 * Reveals an element from left to right (a clip that opens), and fades in a second one when it is done, each time `key`
 * changes. For a chart with several lines that draw together.
 */
export function useRevealIn(key: string, ready: boolean) {
  const revealRef = useRef<SVGSVGElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready || prefersStill()) return;
    const open = revealRef.current?.animate([{ clipPath: "inset(-8px 100% -8px -8px)" }, { clipPath: "inset(-8px -8px -8px -8px)" }], { duration: MOTION_MS, easing: EASE_OUT_CSS });
    const labels = labelsRef.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: MOTION_MS + 150, easing: "ease-out" });
    return () => {
      open?.cancel();
      labels?.cancel();
    };
  }, [key, ready]);
  return { revealRef, labelsRef };
}
