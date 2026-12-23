"use client";

import Link from "next/link";
import { motion, useMotionValueEvent, useTransform } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { AgentMarks } from "./AgentMarks";
import { AppScreen } from "./AppScreen";
import { agentPrompt, HOST, hostSteps, SECTION_IDS } from "./content";
import { CopyButton, useCopy } from "./CopyButton";
import { Deploy } from "./Deploy";
import { SectionHead, TYPE, WRAP } from "./layout";
import { PINS_WIDE, usePin } from "./pin";
import { SCREENS } from "./screens";
import { linesOf, typedAt } from "./terminal";
import { tell } from "./yel/director";
import { Perch } from "./yel/Perch";

/** The typing ends here; the rest of the way is for the browser that opens. */
const TYPED = 0.74;

/** The request to paste in a coding agent. The terminal plays what the agent does as the page scrolls, and at the end the app opens in front of it. */
export function Host({ source, siteUrl }: { source: string | null; siteUrl: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const { pinned, progress } = usePin(track, PINS_WIDE);
  const steps = hostSteps({ siteUrl, cloneUrl: source });
  const prompt = agentPrompt(siteUrl);
  const lines = linesOf(steps);
  const total = lines.reduce((sum, line) => sum + line.text.length, 0);
  const [reached, setReached] = useState(0);
  // Rounded to a letter, so it renders when something changes and not on every frame.
  useMotionValueEvent(progress, "change", (p) => setReached(Math.min(1, Math.round((p / TYPED) * total * 1.2) / (total * 1.2))));
  const { letters, step, done } = typedAt(pinned ? reached : 1, lines);
  const opened = useTransform(progress, [TYPED + 0.02, 0.94], [0, 1]);
  const y = useTransform(opened, (t) => `${(1 - (1 - (1 - t) ** 3)) * 60}%`);
  const opacity = useTransform(opened, [0, 0.35], [0, 1]);
  useEffect(() => {
    tell("host", { to: done ? 0.16 : 0.1 + step * 0.1, act: done ? "cheer" : "look" });
  }, [step, done]);

  return (
    <section id={SECTION_IDS.host} aria-labelledby="host-title" className="border-t border-line">
      <div ref={track} className="lp-pin lp-pin-wide" style={{ "--pin": "340vh" } as CSSProperties}>
        <div className="lp-pin-stage py-16">
          <div className={cx(WRAP, "grid grid-cols-1 items-center gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]")}>
            <div>
              <SectionHead id="host-title" title={HOST.title} lead={HOST.lead} />
              <PromptPill prompt={prompt} />
              <p className="mt-3 text-[14.5px] text-ink-muted">
                <Link href="/docs/hospedar-por-conta-propria" className="underline decoration-line-strong underline-offset-4 hover:text-ink">
                  {HOST.byHand}
                </Link>
              </p>
              <ol className="mt-7 grid gap-5 max-lg:hidden">
                {steps.map((item, index) => (
                  <li key={item.title} aria-current={pinned && index === step ? "step" : undefined} className={cx("border-l-[3px] pl-4 transition-[border-color,opacity] duration-500", !pinned || index === step ? "border-accent" : "border-line", pinned && index > step && "opacity-55")}>
                    <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{item.title}</h3>
                    <p className="mt-0.5 text-[15px] text-ink-muted">{item.text}</p>
                  </li>
                ))}
              </ol>
            </div>
            <div className="relative max-lg:mt-16">
              <Perch id="host" className="inset-x-6 bottom-full" size={68} start={0.1} pace={90} />
              <div className="lp-terminal overflow-hidden">
                <div className="flex h-11 items-center justify-between border-b border-white/10 pr-2 pl-5">
                  <p className="font-mono text-[13px] text-nav-muted">{steps[step].title}</p>
                  <CopyButton text={prompt} label="o pedido para o agente" />
                </div>
                {/* Every letter is always in the page, so it can be read out, selected and copied; the ones to come are only see-through. */}
                <pre tabIndex={0} role="region" aria-label="O que o agente faz para instalar o Plannu" className="yv-scroll overflow-x-auto px-5 whitespace-pre-wrap [overflow-wrap:anywhere] py-5 font-mono text-[12.5px] leading-[1.75] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white sm:text-[14px] lg:min-h-[376px]">
                  {lines.map((line, index) => {
                    const typing = pinned && !done && line.kind !== "output" && letters[index] > 0 && letters[index] < line.text.length;
                    return (
                      <span key={`${line.step}-${line.text}`} className={cx("block", line.kind === "output" ? "text-[#8ea4f0]" : "text-white", index > 0 && lines[index - 1].step !== line.step && "mt-3")}>
                        {line.kind === "output" ? null : <span aria-hidden="true" className={cx("text-accent select-none", letters[index] === 0 && "opacity-0")}>{line.kind === "prompt" ? "> " : "$ "}</span>}
                        {line.text.slice(0, letters[index])}
                        {typing ? <span aria-hidden="true" className="absolute ml-px inline-block h-[1.3em] w-[0.55em] translate-y-[0.2em] bg-accent" /> : null}
                        <span className="opacity-0">{line.text.slice(letters[index])}</span>
                      </span>
                    );
                  })}
                </pre>
              </div>
              <motion.div style={pinned ? { y, opacity } : undefined} className="relative mt-5 lg:absolute lg:right-[-3%] lg:bottom-[-9%] lg:mt-0 lg:w-[56%]">
                <div className="lp-window max-lg:max-h-[230px]">
                  <div className="flex h-9 items-center gap-3 border-b border-line bg-surface-muted px-4">
                    <span aria-hidden="true" className="flex gap-1.5">
                      <span className="size-2.5 rounded-full bg-line-strong" />
                      <span className="size-2.5 rounded-full bg-line-strong" />
                      <span className="size-2.5 rounded-full bg-line-strong" />
                    </span>
                    <span className="rounded-md bg-surface px-3 py-0.5 text-[12.5px] text-ink-muted">{HOST.address}</span>
                  </div>
                  <AppScreen image={SCREENS.reports.desktop} alt={HOST.alt} sizes="(min-width: 1024px) 620px, 94vw" />
                </div>
              </motion.div>
            </div>
            <p className={cx(TYPE.body, "text-ink-muted lg:hidden")}>{HOST.after}</p>
          </div>
        </div>
      </div>
      <Deploy />
    </section>
  );
}

/** Copies the request, with the marks of the agents it was written for. */
function PromptPill({ prompt }: { prompt: string }) {
  const { done, copy } = useCopy(prompt);
  return (
    <button type="button" onClick={copy} className="mt-6 inline-flex min-h-12 max-w-full items-center gap-3 rounded-full border-2 border-accent bg-surface py-2 pr-5 pl-5 text-[15.5px] font-semibold text-ink transition-colors hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
      {done ? <CheckIcon aria-hidden="true" className="size-5" /> : <CopyIcon aria-hidden="true" className="size-5" />}
      <span aria-live="polite">{done ? "Pedido copiado" : HOST.copy}</span>
      <AgentMarks />
    </button>
  );
}
