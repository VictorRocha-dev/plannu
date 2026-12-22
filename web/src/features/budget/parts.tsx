import type { CSSProperties } from "react";
import { FREE_ICON, FREE_NAME } from "@/components/finance/PartMark";
import type { BudgetMonth, PartKind, PartStatus } from "@/domain/budget";
import { cx } from "@/lib/cx";
import { shortMoney } from "../reserve/status";

// What the budget page, the step by step and the dashboard card share about a part.

/** Headline of a part, by what can still be spent or was already saved. */
export function partText(kind: PartKind, { left_cents: left, over_cents: over, used_cents: used, limit_cents: limit }: PartStatus, money: (cents: number) => string = shortMoney): string {
  if (kind === "saving") return used >= limit && used > 0 ? `${money(used)} guardados` : `${money(used)} de ${money(limit)}`;
  return over > 0 ? `${money(over)} a mais` : `${money(left)} livres`;
}

/** One place of the month as the cards and the charts show it. */
export type Slice = { /** null = "Livre". */ id: string | null; icon: string; /** "Livre" has none: it is neutral. */ color?: string; name: string; kind: PartKind; status: PartStatus };

/** The parts in the order of the plan, with "Livre" at the end. */
export const slicesOf = ({ parts, free }: BudgetMonth): Slice[] => [
  ...parts.map((p) => ({ id: p.id, icon: p.icon, color: p.color, name: p.name, kind: p.kind, status: p })),
  { id: null, icon: FREE_ICON, name: FREE_NAME, kind: "spending", status: free },
];

/** Spending that counts in the month. What was saved has its own words. */
export const spentOf = ({ parts, free }: BudgetMonth) => parts.reduce((sum, p) => (p.kind === "saving" ? sum : sum + p.used_cents), free.used_cents);

/** The month went past its total: says it plainly, without alarm. */
export const pastTotalText = (passed: string, month = "Este mês") => `${month} passou ${passed} do valor planejado.`;

/** What "Livre" gave to the parts that went past their limits. */
export const coveredText = (cents: number) => `${shortMoney(cents)} cobriram o que passou nas outras partes`;

/** Line under the name of a part: what was used, or saved, and its limit. */
export function usageText(kind: PartKind, { used_cents: used, limit_cents: limit }: PartStatus): string {
  // The "R$" never parts from its value on narrow phones.
  if (kind === "spending") return `${shortMoney(used)} usados de ${shortMoney(Math.max(0, limit))}`.replaceAll("R$ ", "R$\u00a0");
  // Short of the limit, the headline already has both values.
  return used >= limit && used > 0 ? `Plano do mês: ${shortMoney(limit)}` : "Guardado neste mês";
}

/** Share of the limit already taken, from 0 to 100. In "Livre" it includes what covered the other parts. */
export function takenPercent(kind: PartKind, { limit_cents: limit, left_cents: left, over_cents: over }: PartStatus): number {
  if (kind !== "saving" && over > 0) return 100;
  return limit > 0 ? Math.min(100, Math.max(0, (1 - left / limit) * 100)) : 0;
}

/** Full tone for what was taken and a light one for the rest. Past the limit it takes the warning tone, never red. */
export function partTones(color: string | undefined, over = false) {
  if (over) return { fill: "var(--yv-signal)", track: "var(--yv-signal-soft)" };
  return color ? { fill: `#${color}`, track: `color-mix(in srgb, #${color} 20%, var(--yv-surface))` } : { fill: "var(--yv-text-subtle)", track: "var(--yv-border)" };
}

/** Motion of every bar of the budget, from zero when the page opens. */
export const fillClasses = "block h-full w-(--to) transition-[width] duration-700 ease-[cubic-bezier(.3,.8,.3,1)] motion-reduce:transition-none starting:w-0";

export function PartBar({ label, status, color, saving = false, thin = false, className }: { label: string; status: PartStatus; color?: string; saving?: boolean; thin?: boolean; className?: string }) {
  const percent = takenPercent(saving ? "saving" : "spending", status);
  const { fill, track } = partTones(color, status.over_cents > 0);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(percent)} className={cx("overflow-hidden rounded-full", thin ? "h-2" : "h-2.5", className)} style={{ background: track }}>
      <span className={cx(fillClasses, "rounded-full")} style={{ "--to": `${percent}%`, background: fill } as CSSProperties} />
    </div>
  );
}
