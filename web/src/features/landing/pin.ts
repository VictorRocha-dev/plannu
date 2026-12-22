"use client";

import { useScroll, useSpring, type MotionValue } from "motion/react";
import { useCallback, useSyncExternalStore, type RefObject } from "react";

// A pinned section: `.lp-pin` (landing.css) makes its track tall and its stage sticky, under the same condition as this query.
// Anywhere else (reduced motion, a very short window, no JavaScript) the section is a normal one in its finished state.
const MOVES = "(prefers-reduced-motion: no-preference)";
/** Anywhere the stage fits, phones too. */
export const PINS = `(min-height: 700px) and ${MOVES}, (min-width: 1024px) and (min-height: 600px) and ${MOVES}`;
/** `.lp-pin-wide`: only beside a second column. */
export const PINS_WIDE = `(min-width: 1024px) and (min-height: 600px) and ${MOVES}`;

export function usePin(track: RefObject<HTMLElement | null>, when = PINS): { pinned: boolean; progress: MotionValue<number> } {
  const subscribe = useCallback(
    (change: () => void) => {
      const query = matchMedia(when);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    [when],
  );
  const pinned = useSyncExternalStore(subscribe, () => matchMedia(when).matches, () => false);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  return { pinned, progress: useSpring(scrollYProgress, { stiffness: 160, damping: 34, mass: 0.6, restDelta: 0.0002 }) };
}
