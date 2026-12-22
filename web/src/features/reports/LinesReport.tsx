import { CategoryMark } from "@/components/finance/CategoryMark";
import { formatAmount } from "@/domain/money";
import type { Period, SeriesSection } from "@/domain/reports";
import { cx } from "@/lib/cx";
import { SECTION_TITLES } from "./Breakdown";
import { niceTicks, smoothPath } from "./chartMath";
import { Gridlines, scaleOf, ValueAxis } from "./chartParts";

export type LinesData = { periods: Period[]; sections: SeriesSection[] };

/** Evolution of each category: one line per category over a table of categories × periods. */
export function LinesReport({ periods, sections }: LinesData) {
  return (
    <div>
      {sections
        .filter((s) => s.lines.length > 0)
        .map((section) => (
          <section key={section.kind} aria-label={SECTION_TITLES[section.kind]} className="border-b border-line pb-6 last:border-b-0 last:pb-0 not-first:pt-7">
            <h3 className="mb-4 text-[17px] font-semibold tracking-tight text-ink">{SECTION_TITLES[section.kind]}</h3>
            <LineChart section={section} periods={periods} />
            <SeriesTable section={section} periods={periods} />
          </section>
        ))}
    </div>
  );
}

/** The table below names every line and has its values. */
function LineChart({ section, periods }: { section: SeriesSection; periods: Period[] }) {
  const ticks = niceTicks(0, Math.max(...section.lines.flatMap((l) => l.values)));
  const at = scaleOf(ticks);
  // Biggest categories are drawn last, on top of the others.
  const lines = [...section.lines].reverse();
  return (
    <div aria-hidden="true" className="mb-8 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 pt-2">
      <ValueAxis ticks={ticks} at={at} />
      <div className="relative h-[200px] sm:h-[240px]">
        <Gridlines ticks={ticks} at={at} />
        <svg width="100%" height="100%" viewBox={`0 0 ${Math.max(1, periods.length - 1)} 100`} preserveAspectRatio="none" className="absolute inset-0 overflow-visible">
          {lines.map((line) => (
            <path key={line.key} d={smoothPath(line.values.map((v, i) => [i, at(Math.max(0, v))]))} fill="none" stroke={`#${line.color}`} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <p className="num col-start-2 mt-3 flex justify-between text-[13px] text-ink-subtle">
        <span>{periods[0].shortLabel}</span>
        <span>{periods[periods.length - 1].shortLabel}</span>
      </p>
    </div>
  );
}

function SeriesTable({ section, periods }: { section: SeriesSection; periods: Period[] }) {
  // Separate borders: collapsed ones are left behind by the sticky column.
  return (
    <div role="region" aria-label={`${SECTION_TITLES[section.kind]} por período`} tabIndex={0} className="overflow-x-auto pb-2">
      <table className="w-full border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 border-r border-line bg-surface">
              <span className="sr-only">Categoria</span>
            </th>
            {periods.map((p) => (
              <th key={p.key} scope="col" className="num h-11 min-w-[84px] px-3 text-right text-[14px] font-medium whitespace-nowrap text-ink-muted">
                {p.shortLabel}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {section.lines.map((line) => (
            <tr key={line.key} className="[&:not(:last-child)>*]:border-b">
              <th scope="row" className="sticky left-0 z-10 border-r border-line bg-surface py-1.5 pr-4 pl-1 text-left font-medium text-ink">
                <span className="flex w-28 items-center gap-2.5 sm:w-48">
                  <CategoryMark color={line.color} icon={line.icon} size={32} className="max-sm:hidden" />
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full sm:hidden" style={{ background: `#${line.color}` }} />
                  <span className="truncate" title={line.name}>
                    {line.name}
                  </span>
                </span>
              </th>
              {line.values.map((value, i) => (
                <td key={periods[i].key} className={cx("num h-[52px] border-line px-3 text-right whitespace-nowrap", value ? "text-ink" : "text-ink-subtle")}>
                  {formatAmount(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
