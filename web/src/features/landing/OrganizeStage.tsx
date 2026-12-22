"use client";

import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { useRef, useState } from "react";
import { Amount } from "@/components/finance/Amount";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { cx } from "@/lib/cx";
import { ORGANIZE } from "./content";
import { STATEMENT, type Line } from "./statement";
import { tell } from "./yel/director";
import { Perch } from "./yel/Perch";

const COUNT = STATEMENT.length;
/** How much of the way one line takes; they leave one after the other and overlap a little. */
const SPAN = 0.36;
const startOf = (index: number) => (index / (COUNT - 1)) * (1 - SPAN);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const part = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));

function Row({ line, index, progress, still }: { line: Line; index: number; progress: MotionValue<number>; still: boolean }) {
  const way = useTransform(progress, (p) => (still ? 1 : ease(part(p, startOf(index), startOf(index) + SPAN))));
  // On wide screens it crosses from the paper to its place; `--from` is the distance, in widths of the row itself.
  const x = useTransform(way, (t) => `calc(var(--from) * ${(1 - t).toFixed(4)})`);
  const y = useTransform(way, (t) => -Math.sin(t * Math.PI) * 26);
  const rotate = useTransform(way, (t) => Math.sin(t * Math.PI) * -1.4);
  const raw = useTransform(way, (t) => 1 - part(t, 0.4, 0.62));
  const done = useTransform(way, (t) => part(t, 0.46, 0.72));
  const shown = useTransform(way, (t) => part(t, 0, 0.04));
  return (
    <li className="relative h-[60px]">
      <motion.div style={{ x, y, rotate, opacity: shown }} className="lp-row absolute inset-0 rounded-2xl bg-surface shadow-popover ring-1 ring-line">
        <motion.span aria-hidden="true" style={{ opacity: raw }} className="absolute inset-0 flex items-center overflow-hidden px-4 justify-between gap-4 font-mono text-[13px] whitespace-nowrap text-ink-muted">
          <span className="min-w-0 truncate">{line.raw}</span>
          <span className="shrink-0">{line.value}</span>
        </motion.span>
        <motion.span style={{ opacity: done }} className="absolute inset-0 flex items-center gap-3.5 px-3.5">
          <CategoryMark color={line.color} icon={line.icon} size={38} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] leading-tight font-medium text-ink">{line.name}</span>
            <span className="block truncate text-[13px] text-ink-muted">{line.category}</span>
          </span>
          <Amount cents={line.cents} className="text-[15px] font-semibold" />
        </motion.span>
      </motion.div>
    </li>
  );
}

/** Each line leaves the paper, crosses over and lands as a row of Lançamentos, tied to the scroll. */
export function OrganizeStage() {
  const stage = useRef<HTMLDivElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: stage, offset: ["start 0.78", "end 0.72"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.6 });
  const [landed, setLanded] = useState(COUNT);
  useMotionValueEvent(progress, "change", (p) => {
    const now = still ? COUNT : STATEMENT.filter((_, i) => p >= startOf(i) + SPAN * 0.8).length;
    if (now === landed) return;
    setLanded(now);
    tell("organize", { act: now === COUNT ? "cheer" : "nod" });
  });
  return (
    <div ref={stage} className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-24">
      <div className="rounded-3xl bg-surface-muted px-5 pt-6 pb-8 sm:px-8">
        <h3 className="text-[15px] font-semibold text-ink">{ORGANIZE.before}</h3>
        <ul className="mt-5 grid grid-cols-1 gap-3">
          {STATEMENT.map((line, index) => (
            <li key={line.raw} className={cx("flex h-[60px] items-center justify-between gap-4 px-4 font-mono text-[13.5px] whitespace-nowrap transition-colors duration-500 max-lg:h-7 max-lg:px-0 max-sm:text-[12px]", index < landed ? "text-ink-subtle" : "text-ink")}>
              <span className="min-w-0 truncate">{line.raw}</span>
              <span className="shrink-0">{line.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="relative rounded-3xl border border-line bg-surface px-5 pt-6 pb-8 sm:px-8">
        <Perch id="organize" className="inset-x-6 bottom-full max-lg:hidden" size={66} start={0.88} hello="look" pace={80} />
        <h3 className="flex justify-between text-[15px] font-semibold text-ink">
          {ORGANIZE.after}
          <span className="num font-medium text-ink-muted" aria-hidden="true">
            {landed} de {COUNT}
          </span>
        </h3>
        <ul className="lp-rows mt-5 grid gap-3">
          {STATEMENT.map((line, index) => (
            <Row key={line.raw} line={line} index={index} progress={progress} still={still} />
          ))}
        </ul>
      </div>
    </div>
  );
}
