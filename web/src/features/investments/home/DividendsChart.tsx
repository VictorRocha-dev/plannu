import { monthLabel, monthShort } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { scaleOf, ValueAxis, Gridlines } from "@/features/reports/chartParts";
import { axisMoney, niceTicks } from "@/features/reports/chartMath";
import { useChartCursor } from "@/features/reports/useChartCursor";
import { cx } from "@/lib/cx";
import type { MonthDividends } from "../portfolio-view";
import { panelClasses } from "./panel";

const DOTS = "•••";

/** Proventos received month by month over the last year, from what the person registered. Nothing at all when there are none. */
export function DividendsChart({ months, hidden, className }: { months: MonthDividends[]; hidden: boolean; className?: string }) {
  const total = months.reduce((sum, m) => sum + m.cents, 0);
  if (total <= 0) return null;
  return <Bars months={months} total={total} hidden={hidden} className={className} />;
}

function Bars({ months, total, hidden, className }: { months: MonthDividends[]; total: number; hidden: boolean; className?: string }) {
  const ticks = niceTicks(0, Math.max(...months.map((m) => m.cents), 100));
  const at = scaleOf(ticks);
  const { active, cursorProps } = useChartCursor(months.length);
  const shown = active === null ? null : months[active];
  const center = (i: number) => ((i + 0.5) / months.length) * 100;

  return (
    <section aria-label="Proventos por mês" className={cx(panelClasses, "flex flex-col gap-4 p-5 sm:p-6", className)}>
      <div>
        <h2 className="text-[15.5px] font-semibold tracking-tight text-ink">Proventos por mês</h2>
        <p className="num text-[14px] text-ink-muted">
          <strong className="font-semibold text-ink">{hidden ? `R$ ${DOTS}` : formatBRL(total)}</strong> nos últimos 12 meses, em média {hidden ? `R$ ${DOTS}` : formatBRL(Math.round(total / 12))} por mês
        </p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <p className="sr-only">{months.map((m) => `${monthLabel(m.month)}: ${hidden ? "valor escondido" : formatBRL(m.cents)}`).join("; ")}</p>
        {/* The bars grow with the panel, so it matches the height of the one beside it. */}
        <div className="grid flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <ValueAxis ticks={ticks} at={at} format={hidden ? () => DOTS : axisMoney} />
          <div {...cursorProps} aria-label="Proventos por mês. Use as setas para ver cada mês." className="relative h-32 touch-pan-y lg:h-full lg:min-h-32 rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus">
            <Gridlines ticks={ticks} at={at} />
            <div className="absolute inset-0 flex items-end gap-[6%] px-[1.5%]">
              {months.map((m, i) => (
                <span key={m.month} className="relative flex h-full flex-1 items-end">
                  <span
                    className={cx("w-full rounded-t-md transition-colors", m.cents > 0 ? (active === i ? "bg-accent-hover" : "bg-accent") : "bg-transparent")}
                    style={{ height: `${100 - at(m.cents)}%` }}
                  />
                </span>
              ))}
            </div>
            {shown ? (
              <p
                aria-live="polite"
                className="num pointer-events-none absolute -top-2 z-10 rounded-xl border border-line bg-surface-raised px-3 py-1.5 text-[13.5px] whitespace-nowrap text-ink shadow-popover"
                style={center(active!) < 50 ? { left: `calc(${center(active!)}% + 14px)` } : { right: `calc(${100 - center(active!)}% + 14px)` }}
              >
                <span className="text-ink-muted">{monthLabel(shown.month)}</span> <strong className="font-semibold">{hidden ? DOTS : formatBRL(shown.cents)}</strong>
              </p>
            ) : null}
          </div>
        </div>
        <div aria-hidden="true" className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <span className="invisible text-[13px]">{hidden ? DOTS : axisMoney(ticks.at(-1)!)}</span>
          <span className="flex px-[1.5%] text-center text-[11.5px] text-ink-subtle">
            {months.map((m, i) => (
              <span key={m.month} className={cx("flex-1", i % 2 === 1 && "max-sm:invisible")}>
                {monthShort(m.month).slice(0, 3)}
              </span>
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}
