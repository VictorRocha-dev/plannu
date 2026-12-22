import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";

export type SummaryItem = {
  label: string;
  cents: number;
  /** Classes of the series mark, when the value is drawn in the chart. */
  mark?: string;
  tone?: "success" | "danger";
  /** Shows the plus sign of positive values. */
  signed?: boolean;
};

const TONES = { success: "text-success", danger: "text-danger" };

/** Totals of the report in one line, above the chart. */
export function Summary({ items }: { items: SummaryItem[] }) {
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-5 max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:items-end max-sm:gap-x-4">
      {items.map(({ label, cents, mark, tone, signed }) => (
        <div key={label} className="min-w-0">
          <dt className="flex items-center gap-2 text-[14px] text-ink-muted">
            {mark ? <span aria-hidden="true" className={cx("shrink-0", mark)} /> : null}
            {label}
          </dt>
          <dd className={cx("num mt-1 text-[24px] leading-8 font-semibold tracking-tight whitespace-nowrap max-sm:text-[19px] max-sm:leading-7", tone ? TONES[tone] : "text-ink")}>
            {signed && cents > 0 ? "+" : ""}
            {formatBRL(cents)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
