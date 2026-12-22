"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PartMark } from "@/components/finance/PartMark";
import { formatBRL } from "@/domain/money";
import { fillClasses, partTones } from "@/features/budget/parts";
import { cx } from "@/lib/cx";
import { HERO } from "../content";
import { WRAP } from "../layout";
import { tell } from "../yel/director";
import { Perch } from "../yel/Perch";

const PARTS = HERO.type.parts;
/** The parts the headline shows by itself, once; it ends where it began. */
const SHOW = [1, 3, 4, 1];
const EVERY = 4600;

const leftOf = (index: number) => PARTS[index].limit - PARTS[index].used;

/** The headline and the bar of the month share one choice: the part the sentence is about. Anyone can pick another. */
export function LiveBudget({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(SHOW[0]);
  const [picked, setPicked] = useState(false);
  const reduced = useReducedMotion();
  const amount = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const list = useRef<HTMLUListElement>(null);

  // Written straight to the text: a count of a second does not need sixty renders.
  useEffect(() => {
    const text = amount.current;
    if (!text || reduced) return;
    const run = animate(shown.current, leftOf(active), {
      duration: 1.1,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (value) => {
        shown.current = value;
        text.textContent = formatBRL(Math.round(value));
      },
    });
    return () => run.stop();
  }, [active, reduced]);

  useEffect(() => {
    if (picked || reduced) return;
    const timers = SHOW.slice(1).map((part, i) => setTimeout(() => setActive(part), EVERY * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [picked, reduced]);

  // Yel walks over to the part the sentence is about.
  useEffect(() => {
    const bar = list.current?.children[active] as HTMLElement | undefined;
    if (bar?.parentElement) tell("hero", { to: (bar.offsetLeft + Math.min(bar.offsetWidth, 420) / 2 - bar.parentElement.offsetLeft) / bar.parentElement.offsetWidth, act: "nod" });
  }, [active]);

  const pick = (index: number) => {
    setPicked(true);
    setActive(index);
  };
  const part = PARTS[active];

  return (
    <>
      <div className={WRAP}>
        <h1 id="hero-title" className="text-[clamp(40px,8.3vw,136px)] leading-[0.98] font-semibold tracking-[-0.045em] text-ink">
          <span className="sr-only">{`${HERO.type.title} ${formatBRL(leftOf(SHOW[0]))} ${PARTS[SHOW[0]].phrase}.`}</span>
          <span aria-hidden="true">
            <span className="block">{HERO.type.title}</span>
            <span className="block">
              <span ref={amount} key={reduced ? active : "live"} className="num whitespace-nowrap text-accent">
                {formatBRL(leftOf(active))}
              </span>{" "}
              <span key={active} className="lp-word inline-block whitespace-nowrap">
                {part.phrase}.
              </span>
            </span>
          </span>
        </h1>
      </div>
      <div className="mt-8 sm:mt-10">{children}</div>
      <div className="mt-[84px] px-3 sm:mt-[88px] sm:px-5">
        <div className="relative">
          <Perch id="hero" className="inset-x-0 bottom-full" size={62} start={0.52} hello="wave" pace={190} />
        <ul ref={list} aria-label="Um orçamento de exemplo, parte por parte" className="flex gap-1 sm:gap-1.5">
          {PARTS.map(({ id, icon, color, name, limit, used }, index) => {
            const { fill, track } = partTones(color);
            const on = index === active;
            return (
              <li key={id} className="min-w-0 basis-0" style={{ flexGrow: Math.max(limit, 90_000) }}>
                <button type="button" aria-pressed={on} onClick={() => pick(index)} aria-label={`${name}: ${formatBRL(limit - used)} livres. ${formatBRL(used)} usados de ${formatBRL(limit)}.`} className="group block w-full rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
                  <span className={cx("block h-16 overflow-hidden rounded-xl transition-opacity duration-500 sm:h-[104px] sm:rounded-2xl", on ? "opacity-100" : "opacity-35 group-hover:opacity-70")} style={{ background: track }}>
                    <span className={cx(fillClasses, "duration-1000")} style={{ "--to": `${(used / limit) * 100}%`, background: fill, transitionDelay: `${index * 90}ms` } as CSSProperties} />
                  </span>
                  <span className={"mt-3 flex items-center gap-2.5"}>
                    <PartMark icon={icon} color={color} size={32} />
                    <span className="min-w-0 max-lg:hidden">
                      <span className="block truncate text-[15px] leading-tight font-semibold text-ink">{name}</span>
                      <span className="num block truncate text-[13.5px] text-ink-muted">{formatBRL(limit - used)}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        </div>
      </div>
    </>
  );
}
