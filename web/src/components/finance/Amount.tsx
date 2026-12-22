import { formatAmount } from "@/domain/money";
import { cx } from "@/lib/cx";

/** Signed amount; incomes with a plus sign, "R$" optional. */
export function Amount({ cents, currency = false, tone = "auto", hidden = false, className }: { cents: number; currency?: boolean; tone?: "auto" | "plain" | "danger" | "success"; hidden?: boolean; className?: string }) {
  const color = tone === "plain" ? "" : tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : cents > 0 ? "text-success" : "";
  const text = hidden ? "•••••" : `${cents > 0 && tone === "auto" ? "+" : ""}${formatAmount(cents)}`;
  return (
    <span className={cx("num whitespace-nowrap", color, className)}>
      {currency ? <span className="mr-1 text-[0.8em] font-medium opacity-70">R$</span> : null}
      {text}
    </span>
  );
}
