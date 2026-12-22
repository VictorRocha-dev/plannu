"use client";

import { animate } from "motion/react";
import { useEffect, useRef } from "react";
import { formatBRL } from "@/domain/money";

/** A money value that counts from one number to the other when `on` turns true. Text only; no layout moves. */
export function CountUp({ from, to, on, className }: { from: number; to: number; on: boolean; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    node.textContent = formatBRL(on ? to : from);
    if (!on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = animate(from, to, { duration: 1.5, ease: [0.2, 0.7, 0.2, 1], onUpdate: (value) => (node.textContent = formatBRL(Math.round(value))) });
    return () => run.stop();
  }, [from, to, on]);
  return <span ref={el} className={className}>{formatBRL(to)}</span>;
}
