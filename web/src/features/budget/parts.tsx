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

/** Still to be paid in the month, savings apart. */
export const committedOf = ({ parts, free }: BudgetMonth) => parts.reduce((sum, p) => (p.kind === "saving" ? sum : sum + p.pending_cents), free.pending_cents);

/** What is still to be paid and how the budget stays after it. */
export function committedText(pending: number, after: number): string {
  return `${shortMoney(pending)} comprometidos, ${after < 0 ? `faltam ${shortMoney(-after)}` : `${shortMoney(after)} livres depois`}`.replaceAll("R$ ", "R$\u00a0");
}

/** Same for one part, null with nothing to pay. Saving has no "livre". */
export function pendingText(kind: PartKind, { pending_cents: pending, after_pending_cents: after }: PartStatus): string | null {
  if (pending <= 0) return null;
  return kind === "saving" ? `${shortMoney(pending)} comprometidos` : committedText(pending, after);
}

/** What was paid in the month. What was saved has its own words. */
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

/** Share of the limit taken once what is still to be paid is paid too, from 0 to 100. */
export function committedPercent(kind: PartKind, status: PartStatus): number {
  if (status.pending_cents <= 0) return takenPercent(kind, status);
  const { limit_cents: limit, after_pending_cents: after } = status;
  return limit > 0 ? Math.min(100, Math.max(0, (1 - after / limit) * 100)) : 100;
}

/** Full tone for what was used, a middle one for what is committed and a light one for the rest. Past the limit it takes the warning tone, never red. */
export function partTones(color: string | undefined, over = false) {
  if (over) return { fill: "var(--yv-signal)", committed: "var(--yv-signal)", track: "var(--yv-signal-soft)" };
  const mix = (percent: number) => `color-mix(in srgb, #${color} ${percent}%, var(--yv-surface))`;
  return color ? { fill: `#${color}`, committed: mix(50), track: mix(20) } : { fill: "var(--yv-text-subtle)", committed: "color-mix(in srgb, var(--yv-text-subtle) 50%, var(--yv-border))", track: "var(--yv-border)" };
}

/** Motion of every bar of the budget, from zero when the page opens. */
export const fillClasses = "absolute inset-y-0 left-0 w-(--to) transition-[width] duration-700 ease-[cubic-bezier(.3,.8,.3,1)] motion-reduce:transition-none starting:w-0";

/** The two fills of a bar: what is committed behind what was used. The parent is `relative` and has the track. */
export function BarFills({ kind, status, tones, className }: { kind: PartKind; status: PartStatus; tones: ReturnType<typeof partTones>; className?: string }) {
  const layer = (percent: number, background: string) => <span className={cx(fillClasses, className)} style={{ "--to": `${percent}%`, background } as CSSProperties} />;
  return (
    <>
      {status.pending_cents > 0 ? layer(committedPercent(kind, status), tones.committed) : null}
      {layer(takenPercent(kind, status), tones.fill)}
    </>
  );
}

export function PartBar({ label, status, color, saving = false, thin = false, className }: { label: string; status: PartStatus; color?: string; saving?: boolean; thin?: boolean; className?: string }) {
  const kind = saving ? "saving" : "spending";
  const tones = partTones(color, status.over_cents > 0);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(takenPercent(kind, status))} aria-valuetext={[usageText(kind, status), pendingText(kind, status)].filter(Boolean).join(". ")} className={cx("relative overflow-hidden rounded-full", thin ? "h-2" : "h-2.5", className)} style={{ background: tones.track }}>
      <BarFills kind={kind} status={status} tones={tones} className="rounded-full" />
    </div>
  );
}
