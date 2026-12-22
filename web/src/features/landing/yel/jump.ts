// How Yel jumps, apart from the page so it can be tested. A jump is a crouch, a push that stretches him, a flight, a landing that
// squashes him and a settle. Times are seconds, heights are units of the drawing (136 tall).

export type Leap = { length: number; /** Units off the edge at the top. */ height: number };
export type Jump = {
  /** Up from the edge, in units. */
  up: number;
  /** Positive squashes (wider, shorter), negative stretches (taller, thinner). */
  squash: number;
  /** How high the arms are, 0 to 1. */
  lift: number;
};

/** The cheer of the last day: three jumps, each a little lower. */
export const CELEBRATION: readonly Leap[] = [
  { length: 0.95, height: 56 },
  { length: 0.9, height: 50 },
  { length: 0.85, height: 42 },
];
/** The small hop of a happy Yel standing there. */
export const HOP: readonly Leap[] = [{ length: 0.7, height: 18 }];

export const spanOf = (leaps: readonly Leap[]) => leaps.reduce((sum, leap) => sum + leap.length, 0);

// Where each part of a jump ends, as a fraction of it.
const CROUCH = 0.2;
const PUSH = 0.28;
const LAND = 0.76;
const IMPACT = 0.88;

const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** One jump at `t` (0 to 1) reaching `height`. Starts and ends standing, at rest. */
export function hop(t: number, height: number): Jump {
  if (t <= 0 || t >= 1) return { up: 0, squash: 0, lift: t >= 1 ? 0.85 : 0.15 };
  if (t < CROUCH) {
    const s = smooth(t / CROUCH);
    return { up: 0, squash: mix(0, 0.17, s), lift: mix(0, 0.15, s) };
  }
  if (t < PUSH) {
    // The push off: the squash turns into a stretch while he leaves the edge.
    const s = smooth((t - CROUCH) / (PUSH - CROUCH));
    return { up: 0, squash: mix(0.17, -0.09, s), lift: mix(0.15, 0.9, s) };
  }
  if (t < LAND) {
    const s = (t - PUSH) / (LAND - PUSH);
    return { up: height * 4 * s * (1 - s), squash: mix(-0.09, -0.03, s), lift: mix(0.9, 1, Math.sin(s * Math.PI)) };
  }
  if (t < IMPACT) {
    const s = smooth((t - LAND) / (IMPACT - LAND));
    return { up: 0, squash: mix(-0.03, 0.14, s), lift: mix(0.9, 0.75, s) };
  }
  // Settling: the squash rings out once, smaller each time.
  const s = (t - IMPACT) / (1 - IMPACT);
  return { up: 0, squash: 0.14 * Math.cos(s * Math.PI * 1.5) * (1 - s) ** 1.3, lift: mix(0.75, 0.85, s) };
}

/** A string of jumps at `seconds` from the first. `null` once they are over. */
export function leaping(leaps: readonly Leap[], seconds: number): Jump | null {
  let from = 0;
  for (const leap of leaps) {
    if (seconds < from + leap.length) return hop((seconds - from) / leap.length, leap.height);
    from += leap.length;
  }
  return null;
}
