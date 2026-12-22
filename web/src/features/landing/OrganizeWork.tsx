import { PageLogo } from "@/components/brand/Logo";
import { CheckIcon } from "@/components/icons";
import { formatAmount } from "@/domain/money";
import { cx } from "@/lib/cx";
import type { Beat } from "./organize-timeline";
import { ORGANIZE, organized, processing, STEPS } from "./organize-content";
import { lineOf, LINES, STEP_LINES, STEP_ORDER, type StepId } from "./statement";

/** What the step shows on its line, as the app's chip says it. */
function chipOf(step: StepId) {
  const line = lineOf(STEP_LINES[step]);
  if (step === "read") return `${line.date} · ${formatAmount(line.cents)}`;
  if (step === "category") return line.category;
  if (step === "installment" && line.installment) return `Parcela ${line.installment.number}/${line.installment.total}`;
  return "Já existe";
}

function Mark({ state }: { state: "waiting" | "working" | "done" }) {
  return (
    <span className={cx("lp-tick relative grid size-6 shrink-0 place-items-center rounded-full border-[1.5px]", state === "done" ? "scale-100 border-accent bg-accent text-on-accent" : "border-line-strong bg-surface")}>
      {state === "done" ? <CheckIcon aria-hidden="true" size={14} /> : null}
      {state === "working" ? <span className="lp-spin absolute -inset-[1.5px] rounded-full border-[1.5px] border-transparent border-t-accent" /> : null}
    </span>
  );
}

/** The card of the work: the checklist ticks one step at a time, each with a line of the statement and what it turns into. */
export function OrganizeWork({ beat }: { beat: Beat }) {
  const working = beat.phase === 2;
  const finished = beat.done === STEP_ORDER.length;
  return (
    <div className="flex h-full flex-col">
      <PageLogo height={32} className="self-start" />
      <ol className="relative mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 lg:mt-5 lg:gap-3.5 lg:max-xl:mt-4 lg:max-xl:gap-1">
        <span aria-hidden="true" className="absolute top-3 bottom-8 left-3 w-px -translate-x-1/2 bg-line" />
        {STEP_ORDER.map((step, index) => {
          const line = lineOf(STEP_LINES[step]);
          const done = index < beat.done;
          const active = working && index === beat.done;
          return (
            <li key={step} className="relative flex gap-3">
              <Mark state={done ? "done" : active ? "working" : "waiting"} />
              <div className="min-w-0 flex-1">
                <p className={cx("text-[15px] leading-6 font-medium transition-colors lg:max-xl:text-[13.5px] lg:max-xl:leading-5 duration-500", done || active ? "text-ink" : "text-ink-subtle")}>{STEPS[step]}</p>
                <p className={cx("mt-1 flex h-[22px] items-center gap-2 overflow-hidden whitespace-nowrap transition-opacity duration-500", (done || active) && beat.phase === 2 ? "opacity-100" : "opacity-0")}>
                  <span className="min-w-0 truncate rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] leading-4 text-ink-muted">{line.raw}</span>
                  <span aria-hidden="true" className="text-[12px] text-ink-subtle">→</span>
                  <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[12px] leading-4 font-medium text-accent-text">{chipOf(step)}</span>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="num mt-auto truncate border-t border-line pt-3.5 text-[13.5px] text-ink-muted">
        {beat.phase === 1 && !finished ? ORGANIZE.working : finished ? organized(LINES.length) : processing(LINES.length)}
      </p>
    </div>
  );
}
