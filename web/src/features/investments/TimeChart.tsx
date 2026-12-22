import { useId } from "react";
import { Gridlines, scaleOf, ValueAxis } from "@/features/reports/chartParts";
import { useChartCursor } from "@/features/reports/useChartCursor";
import { cx } from "@/lib/cx";
import { priceTicks } from "./chart";
import { useDrawIn } from "./motion";
import { usePlotSize } from "./usePlotSize";

type TimePoint = { at: string; value: number };
/** A level drawn across the chart, such as the price the person paid on average. */
type ChartReference = { value: number; label: string };
/** Something that happened at a point, such as a buy. */
export type ChartMarker = { index: number; label: string };

type Props = {
  /** Oldest first, at least two. */
  points: TimePoint[];
  formatValue: (value: number) => string;
  formatAxis: (value: number) => string;
  /** The moment of a point, in the tooltip and under the chart. */
  formatAt: (at: string) => string;
  /** Name of the plot, read when it takes the focus. */
  label: string;
  /** The whole chart in words, for screen readers. */
  summary: string;
  /** Hides the values (the eye): the line stays, the numbers go. */
  hidden?: boolean;
  reference?: ChartReference | null;
  markers?: ChartMarker[];
  /** Height of the plot. */
  plotClassName?: string;
  /** Grows to the height of its box instead of the plot's own height (the plot then takes `flex-1`). */
  fill?: boolean;
  /** Draws the line in when it changes, as on entering or on a new range. No motion without it. */
  drawKey?: string;
  className?: string;
};

const DOTS = "•••";

/** One line over time, with a crosshair that follows the pointer or the arrow keys. A single axis, near the values. */
export function TimeChart({ points, formatValue, formatAxis, formatAt, label, summary, hidden = false, reference = null, markers = [], plotClassName = "h-48 sm:h-56", fill = false, drawKey, className }: Props) {
  const gradient = useId();
  // The reference stays in sight: the axis grows to hold it.
  const values = [...points.map((p) => p.value), ...(reference ? [reference.value] : [])];
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const ticks = priceTicks(min, max);
  const at = scaleOf(ticks);
  const last = points.length - 1;
  const { active, cursorProps } = useChartCursor(points.length);
  const shown = active === null ? null : points[active];
  const x = (i: number) => (i / last) * 100;
  // Drawn in the plot's own pixels, so the stroke stays 2px and the fill stays crisp at any width.
  const [plotRef, plot] = usePlotSize<HTMLDivElement>();
  const px = (i: number) => ((i / last) * plot.width).toFixed(1);
  const py = (value: number) => ((at(value) / 100) * plot.height).toFixed(1);
  const line = points.map((p, i) => `${i ? "L" : "M"}${px(i)} ${py(p.value)}`).join("");
  const area = `${line}L${plot.width.toFixed(1)} ${plot.height.toFixed(1)}L0 ${plot.height.toFixed(1)}Z`;
  const end = points[last];
  const { strokeRef, areaRef, dotRef } = useDrawIn(drawKey ?? "", drawKey !== undefined && plot.width > 0);

  return (
    <div className={cx(fill && "flex min-h-0 flex-1 flex-col", className)}>
      <p className="sr-only">{summary}</p>
      <div className={cx("grid grid-cols-[auto_minmax(0,1fr)] gap-x-3", fill && "min-h-0 flex-1")}>
        <ValueAxis ticks={ticks} at={at} format={hidden ? () => DOTS : formatAxis} />
        <div ref={plotRef} {...cursorProps} aria-label={`${label}. Use as setas para ver cada ponto.`} className={cx("relative touch-pan-y rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus", plotClassName)}>
          <Gridlines ticks={ticks} at={at} />
          {plot.width > 0 ? (
            <svg aria-hidden="true" width={plot.width} height={plot.height} viewBox={`0 0 ${plot.width} ${plot.height}`} className="absolute inset-0 overflow-visible">
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--yv-accent)" stopOpacity={0.14} />
                  <stop offset="100%" stopColor="var(--yv-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <g ref={areaRef}>
                <path d={area} fill={`url(#${gradient})`} />
              </g>
              <path ref={strokeRef} pathLength={1} d={line} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          ) : null}
          {reference ? (
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-ink/45" style={{ top: `${at(reference.value)}%` }}>
              <span className="num absolute right-1 -translate-y-[calc(100%+3px)] rounded-md bg-surface/85 px-1.5 text-[12px] leading-5 font-medium whitespace-nowrap text-ink-muted">
                {reference.label}
              </span>
            </div>
          ) : null}
          {markers.map((m) => (
            <span
              key={`${m.index}-${m.label}`}
              aria-hidden="true"
              title={m.label}
              className="pointer-events-none absolute size-2.5 -translate-1/2 rotate-45 rounded-[2px] bg-surface ring-2 ring-ink"
              style={{ left: `${x(m.index)}%`, top: `${at(points[m.index].value)}%` }}
            />
          ))}
          {/* The end of the line: where it is today. */}
          <span ref={dotRef} aria-hidden="true" className="pointer-events-none absolute size-3 -translate-1/2 rounded-full bg-accent ring-3 ring-accent/25" style={{ left: "100%", top: `${at(end.value)}%` }} />
          {shown ? (
            <>
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-line-strong" style={{ left: `${x(active!)}%` }} />
              <span aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-1/2 rounded-full bg-accent ring-2 ring-surface" style={{ left: `${x(active!)}%`, top: `${at(shown.value)}%` }} />
              <p
                aria-live="polite"
                className="num pointer-events-none absolute -top-2 z-10 rounded-xl border border-line bg-surface-raised px-3 py-1.5 text-[13.5px] whitespace-nowrap text-ink shadow-popover"
                style={x(active!) < 50 ? { left: `calc(${x(active!)}% + 10px)` } : { right: `calc(${100 - x(active!)}% + 10px)` }}
              >
                <span className="text-ink-muted">{formatAt(shown.at)}</span> <strong className="font-semibold">{hidden ? DOTS : formatValue(shown.value)}</strong>
                {markers
                  .filter((m) => m.index === active)
                  .map((m) => (
                    <span key={m.label} className="block text-[12.5px] text-ink-muted">
                      {m.label}
                    </span>
                  ))}
              </p>
            </>
          ) : null}
        </div>
      </div>
      <div aria-hidden="true" className={cx("num mt-1.5 flex justify-between text-[12.5px] text-ink-subtle")}>
        <span className="invisible">{hidden ? DOTS : formatAxis(ticks.at(-1)!)}</span>
        <span className="flex flex-1 justify-between pl-3">
          <span>{formatAt(points[0].at)}</span>
          <span>{formatAt(end.at)}</span>
        </span>
      </div>
    </div>
  );
}
