import { formatAmount } from "@/domain/money";
import { cx } from "@/lib/cx";
import { axisMoney } from "./chartMath";

// Value axis shared by the report charts. Positions are percentages, so a chart can have any height.

type AxisProps = { ticks: number[]; at: (value: number) => number };

/** Position of a value, in percent from the top, for ticks in ascending order. */
export function scaleOf(ticks: number[]) {
  const top = ticks[ticks.length - 1];
  return (value: number) => ((top - value) / (top - ticks[0])) * 100;
}

/** Values beside the gridlines. The hidden copies give the column the width of the longest one. Cents unless `format` says otherwise. */
export function ValueAxis({ ticks, at, format = axisMoney }: AxisProps & { format?: (value: number) => string }) {
  return (
    <div aria-hidden="true" className="num relative text-right text-[13px] whitespace-nowrap text-ink-subtle">
      {ticks.map((tick) => (
        <span key={tick} className="invisible block h-0">
          {format(tick)}
        </span>
      ))}
      {ticks.map((tick) => (
        <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${at(tick)}%` }}>
          {format(tick)}
        </span>
      ))}
    </div>
  );
}

export function Gridlines({ ticks, at }: AxisProps) {
  return ticks.map((tick) => <div key={tick} aria-hidden="true" className={cx("pointer-events-none absolute inset-x-0 border-t", tick === 0 ? "border-line-strong" : "border-line")} style={{ top: `${at(tick)}%` }} />);
}

type ChartTipProps = {
  title: string;
  items: { name: string; cents: number; mark: string }[];
  total: { name: string; cents: number };
  /** Center and half the width of the highlighted period, in percent of the chart. */
  center: number;
  half: number;
};

/** Beside the highlighted period, on the side with more room. */
export function ChartTip({ title, items, total, center, half }: ChartTipProps) {
  const onRight = center < 45;
  const offset = `calc(${onRight ? center : 100 - center}% + min(${half}%, 4rem) + 6px)`;
  return (
    <div className="absolute top-1 z-10 w-[12.5rem] rounded-2xl border border-line bg-surface-raised px-4 py-3 text-[14px] text-ink shadow-popover max-sm:w-[11rem] max-sm:px-3" style={onRight ? { left: offset } : { right: offset }}>
      <p className="num font-semibold">{title}</p>
      <dl className="mt-1.5 space-y-1">
        {items.map(({ name, cents, mark }) => (
          <div key={name} className="flex items-center gap-2">
            <span aria-hidden="true" className={mark} />
            <dt className="text-ink-muted">{name}</dt>
            <dd className="num ml-auto font-medium">{formatAmount(cents)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-line pt-1.5">
          <dt className="text-ink-muted">{total.name}</dt>
          <dd className="num font-semibold">{formatAmount(total.cents)}</dd>
        </div>
      </dl>
    </div>
  );
}
