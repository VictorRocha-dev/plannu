import { formatAmount } from "@/domain/money";
import { tagColorIndex } from "@/domain/tag-colors";
import type { FlowRow, ReportGroup } from "@/domain/reports";

// Colors and totals of the report series. Colors come from the brand tokens, so they follow the theme.

/** Fill of the bars: navy for money in, orange for money out. Blue and orange stay apart for color-blind readers. */
export const BAR_FILL = { income: "bg-support", expense: "bg-accent" };

/** The same series as small marks, in the summary and the tooltip. */
export const SERIES_MARKS = {
  income: `size-3 rounded-[4px] ${BAR_FILL.income}`,
  expense: `size-3 rounded-[4px] ${BAR_FILL.expense}`,
  balance: "h-[3px] w-3 rounded-full bg-ink-subtle",
};

/** Compromissos: installments in orange, the part that ends, over the fixed expenses in navy. */
export const COMMITMENT_FILL = { installments: "bg-accent", fixed: "bg-support" };
export const COMMITMENT_MARKS = { installments: `size-3 rounded-[4px] ${COMMITMENT_FILL.installments}`, fixed: `size-3 rounded-[4px] ${COMMITMENT_FILL.fixed}` };

/** Comparar meses: the chosen month in orange, what it is compared with in a neutral. */
export const COMPARE_FILL = { now: "bg-accent", before: "bg-ink-subtle" };
export const COMPARE_MARKS = { now: `size-3 rounded-[4px] ${COMPARE_FILL.now}`, before: `size-3 rounded-[4px] ${COMPARE_FILL.before}` };

/** "+12,00", "-12,00", "0,00". */
export const signedAmount = (cents: number) => `${cents > 0 ? "+" : ""}${formatAmount(cents)}`;

/** Totals of the rows in the table; the balance is the one after the last period. */
export function flowTotals(rows: FlowRow[]) {
  const sum = (key: "income" | "expense" | "result") => rows.reduce((total, r) => total + r[key], 0);
  return { income: sum("income"), expense: sum("expense"), result: sum("result"), balance: rows[rows.length - 1]?.balance ?? 0 };
}

const TAG_COLORS = [
  "var(--yv-accent)",
  "var(--yv-text)",
  "var(--yv-support)",
  "var(--yv-border-strong)",
  "color-mix(in srgb, var(--yv-highlight) 45%, var(--yv-surface))",
  "color-mix(in srgb, var(--yv-text) 45%, var(--yv-surface))",
  "color-mix(in srgb, var(--yv-signal) 70%, var(--yv-surface))",
];

/** Tags have no color of their own: each takes one of the brand's by its id, the same in every section and after others come and go. */
export const tagPaint = (group: ReportGroup) => TAG_COLORS[tagColorIndex(group.key, TAG_COLORS.length)];

export const categoryPaint = (group: ReportGroup) => `#${group.color}`;
