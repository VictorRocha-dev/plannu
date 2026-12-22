"use client";

import { monthShort } from "@/domain/dates";
import type { FlowRow } from "@/domain/reports";
import { cx } from "@/lib/cx";
import { niceTicks, smoothPath } from "./chartMath";
import { ChartTip, Gridlines, scaleOf, ValueAxis } from "./chartParts";
import type { PeriodKey } from "./query";
import { BAR_FILL, SERIES_MARKS } from "./series";
import { useChartCursor } from "./useChartCursor";

/** Short name of a period under the chart; weeks take two lines on phones. */
function periodTick(row: FlowRow, period: PeriodKey): string[] {
  if (period === "diario") return [row.key.slice(8, 10)];
  if (period === "semanal") return row.label.split(" à ");
  if (period === "acumulado") return [row.label];
  return [monthShort(row.key)];
}

/** Money in and out as bars and the balance as a line, on one scale. The table below has the same values. */
export function FlowChart({ rows, period, showBalance }: { rows: FlowRow[]; period: PeriodKey; showBalance: boolean }) {
  const count = rows.length;
  const { active, cursorProps } = useChartCursor(count);
  const balances = showBalance ? rows.map((r) => r.balance) : [];
  const ticks = niceTicks(Math.min(...balances, 0), Math.max(...balances, ...rows.flatMap((r) => [r.income, -r.expense])));
  const at = scaleOf(ticks);
  const zero = at(0);
  const center = (i: number) => ((i + 0.5) / count) * 100;
  // Phones have no room for every label.
  const every = count > 20 ? 5 : count > 8 ? 3 : 1;

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
      <ValueAxis ticks={ticks} at={at} />
      <div
        {...cursorProps}
        aria-label={`Gráfico de entradas${showBalance ? ", saídas e saldo" : " e saídas"}. Use as setas para ver cada período.`}
        className="relative h-[220px] touch-pan-y rounded-lg outline-offset-4 sm:h-[300px]"
      >
        <Gridlines ticks={ticks} at={at} />
        {rows.map((row, i) => (
          <div key={row.key} className={cx("absolute inset-y-0 rounded-lg", i === active && "bg-ink/5")} style={{ left: `${(i / count) * 100}%`, width: `${100 / count}%` }}>
            <div className={cx("absolute inset-x-0 top-0 flex items-end justify-center", count > 12 ? "gap-px sm:gap-0.5" : "gap-1 sm:gap-1.5")} style={{ height: `${zero}%` }}>
              <Bar share={(zero - at(row.income)) / zero} fill={BAR_FILL.income} />
              <Bar share={(zero - at(-row.expense)) / zero} fill={cx(BAR_FILL.expense, "border-b-0")} />
            </div>
          </div>
        ))}
        {showBalance ? (
          <>
            <svg aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${count * 100} 100`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 overflow-visible">
              <path d={smoothPath(rows.map((r, i) => [(i + 0.5) * 100, at(r.balance)]))} fill="none" strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-ink-subtle" />
            </svg>
            {rows.map((row, i) =>
              count <= 12 || i === active ? (
                <span key={row.key} aria-hidden="true" className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-[2.5px] border-ink-subtle bg-surface" style={{ left: `${center(i)}%`, top: `${at(row.balance)}%` }} />
              ) : null,
            )}
          </>
        ) : null}
        <div role="status" className="pointer-events-none">
          {active !== null && rows[active] ? <FlowTip row={rows[active]} showBalance={showBalance} center={center(active)} half={50 / count} /> : null}
        </div>
      </div>
      <div aria-hidden="true" className="num col-start-2 mt-3 flex text-center text-[13px] leading-[17px] text-ink-subtle">
        {rows.map((row, i) => (
          <span key={row.key} className={cx("min-w-0 flex-1", i === active && "font-semibold text-ink", (count - 1 - i) % every !== 0 && "max-sm:invisible")}>
            <span className={cx("flex justify-center whitespace-nowrap", period === "semanal" ? "flex-col text-[12px] lg:flex-row lg:gap-1 lg:text-[13px]" : "max-sm:-mx-4")}>
              {periodTick(row, period).map((part, n) => (
                <span key={part}>
                  {n ? <span className="max-lg:hidden">à </span> : null}
                  {part}
                </span>
              ))}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Nothing for zero; tiny amounts still get a visible sliver. */
function Bar({ share, fill }: { share: number; fill: string }) {
  return <span className={cx("w-[34%] max-w-10 rounded-t-[4px] sm:rounded-t-md", share > 0 && cx("min-h-[3px]", fill))} style={{ height: `${share * 100}%` }} />;
}

function FlowTip({ row, showBalance, ...place }: { row: FlowRow; showBalance: boolean; center: number; half: number }) {
  const items = [
    { name: "Entradas", cents: row.income, mark: SERIES_MARKS.income },
    { name: "Saídas", cents: row.expense, mark: SERIES_MARKS.expense },
    ...(showBalance ? [{ name: "Saldo", cents: row.balance, mark: SERIES_MARKS.balance }] : []),
  ];
  return <ChartTip {...place} title={row.label} items={items} total={{ name: "Resultado", cents: row.result }} />;
}
