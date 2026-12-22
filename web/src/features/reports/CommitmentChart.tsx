"use client";

import { monthLabel, monthShort } from "@/domain/dates";
import type { CommitmentMonth } from "@/domain/report-insights";
import { cx } from "@/lib/cx";
import { niceTicks } from "./chartMath";
import { ChartTip, Gridlines, scaleOf, ValueAxis } from "./chartParts";
import { COMMITMENT_FILL, COMMITMENT_MARKS } from "./series";
import { useChartCursor } from "./useChartCursor";

/** Installments stacked over the fixed expenses, by month. The table below has the same values. */
export function CommitmentChart({ months }: { months: CommitmentMonth[] }) {
  const count = months.length;
  const { active, cursorProps } = useChartCursor(count);
  // A refund bigger than the month's items has no bar.
  const bars = months.map((m) => ({ installments: Math.max(0, m.installments), fixed: Math.max(0, m.fixed) }));
  const ticks = niceTicks(0, Math.max(...bars.map((b) => b.installments + b.fixed)));
  const at = scaleOf(ticks);
  const height = (cents: number) => `${100 - at(cents)}%`;
  const selected = active === null ? undefined : months[active];

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
      <ValueAxis ticks={ticks} at={at} />
      <div {...cursorProps} aria-label="Gráfico de parcelas e despesas fixas por mês. Use as setas para ver cada mês." className="relative h-[220px] touch-pan-y rounded-lg outline-offset-4 sm:h-[300px]">
        <Gridlines ticks={ticks} at={at} />
        {bars.map((bar, i) => (
          <div
            key={months[i].month}
            className={cx("absolute inset-y-0 flex flex-col items-center justify-end rounded-lg", i === active && "bg-ink/5")}
            style={{ left: `${(i / count) * 100}%`, width: `${100 / count}%` }}
          >
            <Segment height={height(bar.installments)} fill={bar.installments ? cx(COMMITMENT_FILL.installments, "rounded-t-[4px] sm:rounded-t-md", bar.fixed > 0 && "border-b-2 border-surface") : null} />
            <Segment height={height(bar.fixed)} fill={bar.fixed ? cx(COMMITMENT_FILL.fixed, !bar.installments && "rounded-t-[4px] sm:rounded-t-md") : null} />
          </div>
        ))}
        <div role="status" className="pointer-events-none">
          {active !== null && selected ? (
            <ChartTip
              title={monthLabel(selected.month)}
              items={[
                { name: "Parcelas", cents: selected.installments, mark: COMMITMENT_MARKS.installments },
                { name: "Fixas", cents: selected.fixed, mark: COMMITMENT_MARKS.fixed },
              ]}
              total={{ name: "Total", cents: selected.total }}
              center={((active + 0.5) / count) * 100}
              half={50 / count}
            />
          ) : null}
        </div>
      </div>
      <div aria-hidden="true" className="num col-start-2 mt-3 flex text-center text-[13px] leading-[17px] text-ink-subtle">
        {months.map(({ month }, i) => (
          // Phones have no room for every label.
          <span key={month} className={cx("min-w-0 flex-1", i === active && "font-semibold text-ink", i % 3 !== 0 && "max-sm:invisible")}>
            <span className="flex justify-center whitespace-nowrap max-sm:-mx-4">{monthShort(month)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Nothing for zero; tiny amounts still get a visible sliver. */
function Segment({ height, fill }: { height: string; fill: string | null }) {
  return fill ? <span className={cx("min-h-[3px] w-[46%] max-w-12 shrink-0", fill)} style={{ height }} /> : null;
}
