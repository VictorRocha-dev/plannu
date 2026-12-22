import { useEffect, useRef } from "react";
import { CheckIcon, TrophyIcon } from "@/components/icons";
import { formatBRL } from "@/domain/money";
import type { Milestone } from "@/domain/reserve";
import { axisMoney } from "@/features/reports/chartMath";
import { cx } from "@/lib/cx";
import { plural } from "@/lib/format";

const STATE_TEXT: Record<Milestone["state"], string> = { reached: "conquistada", current: "em andamento", locked: "mais adiante" };

/** More steps than this sit closer together, with a label on every other one. */
const ROOMY_STEPS = 8;

/** Small steps joined by a line that fills up to the current position. It scrolls inside its own box, with the current step in the middle. */
export function MilestoneTrack({ milestones, share }: { milestones: Milestone[]; /** Share of the current step, from 0 to 1. */ share: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  const last = milestones.length - 1;
  const found = milestones.findIndex((m) => m.state === "current");
  const current = found < 0 ? last : found;
  const dense = milestones.length > ROOMY_STEPS;
  const reached = milestones.filter((m) => m.state === "reached").length;

  // Moves only the box, never the page.
  useEffect(() => {
    const box = scroller.current;
    const step = currentRef.current;
    if (box && step) box.scrollLeft = step.offsetLeft - (box.clientWidth - step.offsetWidth) / 2;
  }, [current, last]);

  const hasLabel = (i: number) => {
    if (!dense || i === current) return true;
    // Neighbors have no room for two labels.
    if (i === last) return current !== last - 1;
    return i !== last - 1 && (current - i) % 2 === 0;
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">Etapas</h2>
        <p className="num text-[14px] text-ink-muted">
          {reached === milestones.length ? "Todas conquistadas" : reached ? `Você já conquistou ${plural(reached, "etapa", "etapas")}` : null}
        </p>
      </div>
      <div
        ref={scroller}
        tabIndex={0}
        role="group"
        aria-label="Etapas da reserva"
        className="relative isolate -mx-5 mt-3 overflow-x-auto px-5 -outline-offset-2 [mask-image:linear-gradient(to_right,transparent,#000_28px,#000_calc(100%-28px),transparent)] [scrollbar-width:none] sm:-mx-7 sm:px-7"
      >
        <ol className="flex">
          {milestones.map((m, i) => {
            const fill = m.state === "reached" ? 1 : m.state === "current" ? share : 0;
            return (
              <li key={m.cents} ref={i === current ? currentRef : undefined} className={cx("relative flex flex-1 flex-col items-center", dense ? "min-w-14" : "min-w-[72px]")}>
                {i > 0 ? (
                  <span aria-hidden="true" className="absolute top-[21px] right-1/2 h-0.5 w-full bg-line">
                    <span className="block h-full bg-accent transition-[width] duration-1000" style={{ width: `${fill * 100}%` }} />
                  </span>
                ) : null}
                <span aria-hidden="true" className="relative z-10 grid h-11 place-items-center">
                  <StepMark state={m.state} share={fill} target={i === last} />
                </span>
                <span aria-hidden="true" className={cx("num mt-1 h-5 text-[12.5px] leading-5 whitespace-nowrap", i === current ? "font-semibold text-ink" : "text-ink-muted")}>
                  {hasLabel(i) ? axisMoney(m.cents) : null}
                </span>
                <span className="sr-only">
                  Etapa de {formatBRL(m.cents)}, {STATE_TEXT[m.state]}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** Orange with a check, a ring that fills up, or a quiet dot. The target has the trophy. */
function StepMark({ state, share, target }: { state: Milestone["state"]; share: number; target: boolean }) {
  if (state === "current") {
    return (
      <span className="relative grid size-11 place-items-center rounded-full bg-surface text-ink">
        <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="3">
          <circle cx="22" cy="22" r="19.5" className="stroke-line" />
          {share > 0 ? <circle cx="22" cy="22" r="19.5" pathLength={100} strokeDasharray={`${share * 100} 100`} className="stroke-accent transition-[stroke-dasharray] duration-1000" /> : null}
        </svg>
        {target ? <TrophyIcon className="size-5" /> : <span className="num text-[11.5px] font-semibold">{Math.floor(share * 100)}%</span>}
      </span>
    );
  }
  if (target) {
    return (
      <span className={cx("grid size-9 place-items-center rounded-full", state === "reached" ? "bg-accent text-on-accent" : "bg-surface-muted text-ink-muted")}>
        <TrophyIcon variant={state === "reached" ? "bold" : "linear"} className="size-5" />
      </span>
    );
  }
  if (state === "locked") return <span className="size-2.5 rounded-full bg-line-strong ring-4 ring-surface" />;
  return (
    <span className="grid size-5 place-items-center rounded-full bg-accent text-on-accent">
      <CheckIcon className="size-3.5" />
    </span>
  );
}
