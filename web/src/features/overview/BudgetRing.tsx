import type { CSSProperties } from "react";
import type { BudgetView } from "@/server/api/budget";
import { committedPercent, partTones, slicesOf, spentOf, takenPercent } from "../budget/parts";

const WIDTH = 13;
const RADIUS = 50 - WIDTH / 2;
/** Between two parts, in percent of the turn. */
const GAP = 1.2;

/** The month in one turn: each part takes its share of the total and fills up as it is used. The names are beside it. */
export function BudgetRing({ budget, size }: { budget: BudgetView; size: number }) {
  const slices = slicesOf(budget).filter(({ status }) => status.limit_cents > 0);
  const total = slices.reduce((sum, { status }) => sum + status.limit_cents, 0);
  const arcs = slices.map((slice, i) => {
    const turn = (cents: number) => (cents / total) * 100;
    return { ...slice, start: turn(slices.slice(0, i).reduce((sum, { status }) => sum + status.limit_cents, 0)), length: Math.max(0.8, turn(slice.status.limit_cents) - GAP) };
  });
  const percent = Math.round((spentOf(budget) / budget.total_cents) * 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox="0 0 100 100" className="size-full -rotate-90" fill="none" strokeWidth={WIDTH}>
        {arcs.map(({ id, color, kind, status, start, length }) => {
          const { fill, committed, track } = partTones(color);
          const arc = { cx: 50, cy: 50, r: RADIUS, pathLength: 100, strokeDashoffset: -start };
          const layers = [
            { tone: committed, length: status.pending_cents > 0 ? (length * committedPercent(kind, status)) / 100 : 0 },
            { tone: fill, length: (length * takenPercent(kind, status)) / 100 },
          ];
          return (
            <g key={id ?? "free"}>
              <circle {...arc} strokeDasharray={`${length} 100`} style={{ stroke: track }} />
              {layers.map(({ tone, length: to }) =>
                to > 0 ? (
                  <circle
                    key={tone}
                    {...arc}
                    className="transition-[stroke-dasharray] duration-700 ease-[cubic-bezier(.3,.8,.3,1)] [stroke-dasharray:var(--to)] motion-reduce:transition-none starting:[stroke-dasharray:0_100]"
                    style={{ stroke: tone, "--to": `${to} 100` } as CSSProperties}
                  />
                ) : null,
              )}
            </g>
          );
        })}
      </svg>
      <p className="num absolute inset-0 grid place-content-center text-center text-[17px] leading-5 font-semibold text-ink">
        {percent}%<span className="block text-[12px] leading-4 font-normal text-ink-muted">usado</span>
      </p>
    </div>
  );
}
