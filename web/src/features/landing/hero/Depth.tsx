"use client";

import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { createContext, use, useEffect, useMemo, type ReactNode } from "react";

type Space = { x: MotionValue<number>; y: MotionValue<number>; scroll: MotionValue<number> };
const SpaceContext = createContext<Space | null>(null);
const SOFT = { stiffness: 60, damping: 18, mass: 0.8 };

/** A small space whose layers move apart with the pointer and with the scroll. Still with reduced motion. */
export function Depth({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const x = useSpring(pointerX, SOFT);
  const y = useSpring(pointerY, SOFT);
  const { scrollY } = useScroll();
  const scroll = useSpring(useTransform(scrollY, [0, 900], [0, reduced ? 0 : 1]), { stiffness: 140, damping: 30, mass: 0.6 });
  useEffect(() => {
    if (reduced || !matchMedia("(pointer: fine)").matches) return;
    const move = (event: PointerEvent) => {
      pointerX.set((event.clientX / innerWidth) * 2 - 1);
      pointerY.set((event.clientY / innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [reduced, pointerX, pointerY]);
  const space = useMemo(() => ({ x, y, scroll }), [x, y, scroll]);
  return (
    <SpaceContext value={space}>
      <div className={className}>{children}</div>
    </SpaceContext>
  );
}

/** `depth`: how many pixels it follows the pointer. `rise`: how far it goes while the hero leaves the screen. */
export function Layer({ depth, rise, className, children }: { depth: number; rise: number; className?: string; children: ReactNode }) {
  const space = use(SpaceContext);
  if (!space) throw new Error("Layer outside Depth");
  const x = useTransform(space.x, (v) => v * depth);
  const y = useTransform([space.y, space.scroll], ([v, s]: number[]) => v * depth * 0.6 + s * rise);
  return (
    <motion.div className={className} style={{ x, y }}>
      {children}
    </motion.div>
  );
}
