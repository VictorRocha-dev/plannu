"use client";

import { cx } from "@/lib/cx";
import { niceTicks } from "@/features/reports/chartMath";
import { Gridlines, scaleOf, ValueAxis } from "@/features/reports/chartParts";
import { useChartCursor } from "@/features/reports/useChartCursor";
import { count, shortDay } from "./format";

type Day = { day: string; accounts: number };

const plural = (n: number) => `${count(n)} ${n === 1 ? "conta nova" : "contas novas"}`;

/**
 * New accounts per day as one series of bars on a zero-based scale (the report charts' axis and gridlines). A table for
 * screen readers has the same values; arrow keys walk the days.
 */
export function NewAccountsChart({ days }: { days: Day[] }) {
  const total = days.length;
  const { active, cursorProps } = useChartCursor(total);
  const max = Math.max(...days.map((d) => d.accounts), 0);
  // Whole accounts only: no gridline at "0,5".
  const ticks = niceTicks(0, max, Math.min(4, Math.max(1, max)));
  const at = scaleOf(ticks);
  const shown = active === null ? null : days[active];
  const center = active === null ? 0 : ((active + 0.5) / total) * 100;

  return (
    <div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
        <ValueAxis ticks={ticks} at={at} format={(n) => count(n)} />
        <div {...cursorProps} aria-label="Gráfico de novas contas por dia. Use as setas para ver cada dia." className="relative h-[200px] touch-pan-y rounded-lg outline-offset-4 sm:h-[260px]">
          <Gridlines ticks={ticks} at={at} />
          <div className="absolute inset-0 flex">
            {days.map((d, i) => (
              <div key={d.day} className={cx("relative flex-1 rounded-lg", i === active && "bg-ink/5")}>
                <span
                  className={cx("absolute bottom-0 left-1/2 w-[62%] max-w-6 -translate-x-1/2 rounded-t-[4px] bg-support sm:rounded-t-md", d.accounts > 0 && "min-h-[3px]")}
                  style={{ height: `${100 - at(d.accounts)}%` }}
                />
              </div>
            ))}
          </div>
          <div role="status" className="pointer-events-none">
            {shown ? (
              <div
                className="absolute top-1 z-10 w-[11rem] rounded-2xl border border-line bg-surface-raised px-4 py-3 text-[14px] text-ink shadow-popover"
                style={center < 50 ? { left: `calc(${center}% + 14px)` } : { right: `calc(${100 - center}% + 14px)` }}
              >
                <p className="num font-semibold">{shortDay(shown.day)}</p>
                <p className="text-ink-muted">{plural(shown.accounts)}</p>
              </div>
            ) : null}
          </div>
        </div>
        <div aria-hidden="true" className="num col-start-2 mt-3 flex text-center text-[13px] leading-[17px] text-ink-subtle">
          {days.map((d, i) => (
            <span key={d.day} className={cx("min-w-0 flex-1", i === active && "font-semibold text-ink", (total - 1 - i) % 7 !== 0 && "invisible")}>
              <span className="flex justify-center whitespace-nowrap max-sm:-mx-4">{shortDay(d.day)}</span>
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>Novas contas por dia, nos últimos 30 dias</caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">Novas contas</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{shortDay(d.day)}</th>
              <td>{d.accounts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
