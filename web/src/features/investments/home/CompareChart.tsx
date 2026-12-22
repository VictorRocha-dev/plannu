import { useId } from "react";
import { Gridlines, scaleOf, ValueAxis } from "@/features/reports/chartParts";
import { useChartCursor } from "@/features/reports/useChartCursor";
import { cx } from "@/lib/cx";
import { priceTicks } from "../chart";
import { useRevealIn } from "../motion";
import { changeText } from "../text";
import { usePlotSize } from "../usePlotSize";

export type CompareSeries = {
  key: string;
  label: string;
  /** The short name written at the end of the line. */
  short: string;
  /** Return since the first moment, as a fraction; null where unknown. One per moment. */
  values: (number | null)[];
  /** Stroke color, as a text color class (the line is painted with `currentColor`). */
  tone: string;
  /** Thicker, with a soft area under it, drawn last: the person's own line. */
  main?: boolean;
};

type Props = {
  moments: string[];
  series: CompareSeries[];
  formatAt: (at: string) => string;
  label: string;
  summary: string;
  /** Grows to the height of its box (the plot takes `flex-1`). */
  fill?: boolean;
  /** Draws the lines in when it changes. */
  drawKey?: string;
};

const PERCENT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const axisPercent = (n: number) => `${PERCENT.format(n)}%`;
/** Least room between two end labels, in pixels. */
const LABEL_GAP = 17;

const lastIndexOf = (values: (number | null)[]) => {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null && Number.isFinite(values[i])) return i;
  return -1;
};

/**
 * Lines of return over the same moments, all in % on one axis (never two scales). Each line ends in a dot with its name beside it,
 * and a crosshair lists every line.
 */
export function CompareChart({ moments, series, formatAt, label, summary, fill = false, drawKey }: Props) {
  const gradient = useId();
  const known = series.flatMap((s) => s.values.filter((v): v is number => v !== null && Number.isFinite(v)).map((v) => v * 100));
  // Zero is the start of every line: it stays in sight.
  const ticks = priceTicks(Math.min(0, ...known), Math.max(0, ...known));
  const at = scaleOf(ticks);
  const last = Math.max(1, moments.length - 1);
  const x = (i: number) => (i / last) * 100;
  const { active, cursorProps } = useChartCursor(moments.length);
  const ordered = [...series].sort((a, b) => Number(!!a.main) - Number(!!b.main));
  const [plotRef, plot] = usePlotSize<HTMLDivElement>();
  const { revealRef, labelsRef } = useRevealIn(drawKey ?? "", drawKey !== undefined && plot.width > 0);
  const px = (i: number) => (i / last) * plot.width;
  const py = (v: number) => (at(v * 100) / 100) * plot.height;

  /** Breaks the line where a value is missing. */
  const pathOf = (values: (number | null)[]) => {
    let pen = false;
    return values
      .map((v, i) => {
        if (v === null || !Number.isFinite(v)) {
          pen = false;
          return "";
        }
        const step = `${pen ? "L" : "M"}${px(i).toFixed(1)} ${py(v).toFixed(1)}`;
        pen = true;
        return step;
      })
      .join("");
  };

  // The end of each line, and its label pushed apart from the others so none overlaps.
  const ends = series
    .map((s) => ({ s, i: lastIndexOf(s.values) }))
    .filter((e) => e.i >= 0)
    .map((e) => ({ ...e, y: py(e.s.values[e.i]!), labelY: py(e.s.values[e.i]!) }))
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) ends[k].labelY = Math.max(ends[k].labelY, ends[k - 1].labelY + LABEL_GAP);
  const overflow = ends.length ? ends[ends.length - 1].labelY - plot.height : 0;
  if (overflow > 0) for (const e of ends) e.labelY -= overflow;

  const main = series.find((s) => s.main);
  const mainEnd = main ? lastIndexOf(main.values) : -1;
  const mainFirst = main ? main.values.findIndex((v) => v !== null && Number.isFinite(v)) : -1;
  const area = main && mainEnd > 0 && plot.width > 0 ? `${pathOf(main.values)}L${px(mainEnd).toFixed(1)} ${plot.height}L${px(mainFirst).toFixed(1)} ${plot.height}Z` : null;

  return (
    <div className={cx(fill && "flex min-h-0 flex-1 flex-col")}>
      <p className="sr-only">{summary}</p>
      <div className={cx("grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3", fill && "min-h-0 flex-1")}>
        <ValueAxis ticks={ticks} at={at} format={axisPercent} />
        <div ref={plotRef} {...cursorProps} aria-label={`${label}. Use as setas para ver cada ponto.`} className={cx("relative touch-pan-y rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus", "h-56 sm:h-64", fill && "lg:h-full lg:min-h-40")}>
          <Gridlines ticks={ticks} at={at} />
          {plot.width > 0 ? (
            <svg ref={revealRef} aria-hidden="true" width={plot.width} height={plot.height} viewBox={`0 0 ${plot.width} ${plot.height}`} className="absolute inset-0 overflow-visible">
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--yv-accent)" stopOpacity={0.16} />
                  <stop offset="100%" stopColor="var(--yv-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {area ? <path d={area} fill={`url(#${gradient})`} /> : null}
              {ordered.map((s) => (
                <path key={s.key} d={pathOf(s.values)} fill="none" stroke="currentColor" className={s.tone} strokeWidth={s.main ? 2.5 : 1.5} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {ordered.map((s) => {
                const i = lastIndexOf(s.values);
                return i < 0 ? null : <circle key={s.key} cx={px(i)} cy={py(s.values[i]!)} r={s.main ? 4 : 3} fill="currentColor" className={cx(s.tone, "stroke-surface")} strokeWidth={1.5} />;
              })}
            </svg>
          ) : null}
          {active !== null ? (
            <>
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-line-strong" style={{ left: `${x(active)}%` }} />
              {ordered.map((s) => {
                const v = s.values[active];
                return v === null || v === undefined || !Number.isFinite(v) ? null : (
                  <span key={s.key} aria-hidden="true" className={cx("pointer-events-none absolute size-2.5 -translate-1/2 rounded-full bg-current ring-2 ring-surface", s.tone)} style={{ left: `${x(active)}%`, top: `${at(v * 100)}%` }} />
                );
              })}
              <div
                aria-live="polite"
                className="num pointer-events-none absolute top-1 z-10 w-max min-w-40 rounded-2xl border border-line bg-surface-raised px-3.5 py-2.5 text-[13.5px] text-ink shadow-popover"
                style={x(active) < 50 ? { left: `calc(${x(active)}% + 12px)` } : { right: `calc(${100 - x(active)}% + 12px)` }}
              >
                <p className="font-semibold">{formatAt(moments[active])}</p>
                <dl className="mt-1 space-y-0.5">
                  {series.map((s) => {
                    const v = s.values[active];
                    return (
                      <div key={s.key} className="flex items-center gap-2">
                        <span aria-hidden="true" className={cx("h-0.5 w-3 rounded-full bg-current", s.tone)} />
                        <dt className="text-ink-muted">{s.label}</dt>
                        <dd className="ml-auto pl-3 font-semibold">{v === null || v === undefined ? "—" : changeText(v)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </>
          ) : null}
        </div>
        {/* The name of each line where it ends: read without going to the legend. */}
        <div ref={labelsRef} aria-hidden="true" className="relative w-[4.25rem]">
          {ends.map((e) => (
            <span
              key={e.s.key}
              // Orange text needs its darker form on light to stay readable; on dark the line's own orange already is.
              className={cx("absolute left-0 -translate-y-1/2 text-[12.5px] leading-4 font-semibold whitespace-nowrap", e.s.main ? "text-accent-text dark:text-accent" : e.s.tone)}
              style={{ top: e.labelY }}
            >
              {e.s.short}
            </span>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="num mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 text-[12.5px] text-ink-subtle">
        <span className="invisible">{axisPercent(ticks.at(-1)!)}</span>
        <span className="flex justify-between">
          <span>{formatAt(moments[0])}</span>
          <span>{formatAt(moments.at(-1)!)}</span>
        </span>
        <span className="w-[4.25rem]" />
      </div>
    </div>
  );
}
