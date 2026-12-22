import type { ReactNode } from "react";
import { formatPercent } from "@/lib/format";
import { cx } from "@/lib/cx";
import { donutSlice } from "@/features/reports/chartMath";
import { maskedMoney } from "./text";

export type ShareItem = { key: string; label: string; /** Hex without "#". */ color: string; value_cents: number; share: number };

const OUTER = 100;
const INNER = 74;

const pct = (share: number) => formatPercent(Math.round(share * 1000) / 1000);

type DonutProps = {
  items: ShareItem[];
  noun: [one: string, many: string];
  total: number;
  hidden: boolean;
  /** What goes in the middle instead of the count and the total. */
  center?: ReactNode;
  /** The group in focus: the other slices fade. */
  active?: string | null;
  /** How much of the ring is drawn, from 0 to 1: the slices sweep in from the top as it grows. */
  sweep?: number;
  /** Called when the mouse goes over a slice (its key) and leaves the ring (null). */
  onActive?: (key: string | null) => void;
  className?: string;
};

/** The share of each group as a ring, with how many there are and the total in the middle. The legend carries the same numbers in text. */
export function ShareDonut({ items, noun, total, hidden, center, active = null, sweep = 1, onActive, className }: DonutProps) {
  const slices = items.map((item, i) => {
    const from = items.slice(0, i).reduce((sum, before) => sum + before.share, 0);
    return { item, from: from * sweep, to: (from + item.share) * sweep };
  });
  const count = `${items.length} ${items.length === 1 ? noun[0] : noun[1]}`;
  return (
    <div className={cx("relative mx-auto aspect-square w-full max-w-[220px]", className)}>
      <svg viewBox="-104 -104 208 208" role="img" aria-label={`${count}: ${items.map((i) => `${i.label} ${pct(i.share)}`).join(", ")}`} className="size-full"
        onPointerLeave={onActive ? (event) => event.pointerType === "mouse" && onActive(null) : undefined}
      >
        {/* While the ring sweeps in, a slice thinner than its gaps is not drawn yet. */}
        {slices.filter(({ from, to }) => sweep === 1 || items.length === 1 || to - from > 0.004).map(({ item, from, to }) => {
          const focused = active === item.key && items.length > 1;
          // A thin gap between slices; a single one closes the ring. The slice in focus grows a little outwards.
          return (
            <path
              key={item.key}
              d={donutSlice(focused ? OUTER + 3 : OUTER, focused ? INNER - 2 : INNER, from + (items.length > 1 ? 0.002 : 0), to - (items.length > 1 ? 0.002 : 0))}
              fill={`#${item.color}`}
              className={cx("transition-opacity duration-200", onActive && "cursor-pointer")}
              opacity={active === null || active === item.key ? 1 : 0.28}
              onPointerEnter={onActive ? (event) => event.pointerType === "mouse" && onActive(item.key) : undefined}
              onClick={onActive ? () => onActive(active === item.key ? null : item.key) : undefined}
            />
          );
        })}
      </svg>
      <div aria-hidden="true" className="num pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {center ?? (
          <>
            <span className="text-[13px] leading-5 text-ink-muted">{count}</span>
            <span className="text-[17px] leading-6 font-semibold tracking-tight text-ink">{maskedMoney(total, hidden)}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** One line per group, with its value and a bar of its share: the detailed view of the ring. */
export function ShareList({ items, hidden, active = null, onActive }: { items: ShareItem[]; hidden: boolean; active?: string | null; onActive?: (key: string | null) => void }) {
  return (
    <ul className="divide-y divide-line" onPointerLeave={onActive ? (event) => event.pointerType === "mouse" && onActive(null) : undefined}>
      {items.map((item) => (
        <li
          key={item.key}
          className={cx("num flex items-center gap-3 py-3 transition-opacity duration-200", active !== null && active !== item.key && "opacity-45")}
          onPointerEnter={onActive ? (event) => event.pointerType === "mouse" && onActive(item.key) : undefined}
        >
          <span aria-hidden="true" className="size-3 shrink-0 rounded-[4px]" style={{ background: `#${item.color}` }} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-medium text-ink">{item.label}</span>
            <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink/6">
              <span className="block h-full rounded-full" style={{ width: `${item.share * 100}%`, background: `#${item.color}` }} />
            </span>
          </span>
          <span className="w-28 shrink-0 text-right">
            <span className="block text-[14.5px] font-semibold text-ink">{maskedMoney(item.value_cents, hidden)}</span>
            <span className="block text-[13px] text-ink-muted">{pct(item.share)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
