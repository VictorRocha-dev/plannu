"use client";

import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { createContext, use, useEffect, useMemo, type ReactNode } from "react";

type Space = { x: MotionValue<number>; y: MotionValue<number> };
const SpaceContext = createContext<Space | null>(null);
const SOFT = { stiffness: 50, damping: 20, mass: 0.9 };

/** A space whose pieces drift a little with the pointer (-1 to 1 across the window). Still with reduced motion or a touch screen. */
export function FloatField({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const x = useSpring(pointerX, SOFT);
  const y = useSpring(pointerY, SOFT);
  useEffect(() => {
    if (reduced || !matchMedia("(pointer: fine)").matches) return;
    const move = (event: PointerEvent) => {
      pointerX.set((event.clientX / innerWidth) * 2 - 1);
      pointerY.set((event.clientY / innerHeight) * 2 - 1);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, [reduced, pointerX, pointerY]);
  const space = useMemo(() => ({ x, y }), [x, y]);
  return (
    <SpaceContext value={space}>
      <div className={className} aria-hidden="true">
        {children}
      </div>
    </SpaceContext>
  );
}

/**
 * One piece. `depth`: pixels it follows the pointer. `rise`: how much of the scroll it follows, from -1 to 1 (a negative number
 * moves it up as the page goes down, a positive one lets it lag). Only transforms, so it stays at 60 fps.
 */
export function Floater({ depth, rise, className, children }: { depth: number; rise: number; className?: string; children: ReactNode }) {
  const space = use(SpaceContext);
  if (!space) throw new Error("Floater outside FloatField");
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const lift = useSpring(useTransform(scrollY, [0, 800], [0, reduced ? 0 : rise * 800]), { stiffness: 140, damping: 30, mass: 0.6 });
  const x = useTransform(space.x, (v) => v * depth);
  const y = useTransform([space.y, lift], ([v, s]: number[]) => v * depth * 0.6 + s);
  return (
    <motion.div className={className} style={{ x, y }}>
      {children}
    </motion.div>
  );
}
