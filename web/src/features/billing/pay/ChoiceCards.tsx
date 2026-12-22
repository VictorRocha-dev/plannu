"use client";

import type { ReactNode } from "react";
import type { IconType } from "@/components/icons";
import { cx } from "@/lib/cx";

export interface Choice<T extends string> {
  value: T;
  title: string;
  /** Second line: a price, a short promise. */
  detail?: ReactNode;
  /** A small badge beside the title ("economize 17%"). */
  badge?: string;
  icon?: IconType;
}

/**
 * A short list of cards where one is chosen: real radio inputs (keyboard and screen reader for free) drawn as cards. The chosen
 * one stays neutral, with a dark outline, so the accent colour is left for the action.
 */
export function ChoiceCards<T extends string>({ label, value, onChange, choices, columns }: { label: string; value: T; onChange: (value: T) => void; choices: Choice<T>[]; columns: 2 | 3 }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid gap-2.5", columns === 2 ? "sm:grid-cols-2" : "grid-cols-3")}>
      {choices.map(({ value: v, title, detail, badge, icon: Icon }) => (
        <label
          key={v}
          className={cx(
            "relative flex min-w-0 cursor-pointer rounded-2xl border bg-surface px-3.5 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
            columns === 3 ? "flex-col items-center gap-1.5 text-center" : "flex-col gap-0.5",
            v === value ? "border-ink bg-surface-muted shadow-[inset_0_0_0_1px_var(--yv-text)]" : "border-line hover:border-line-strong",
          )}
        >
          <input type="radio" name={label} value={v} checked={v === value} onChange={() => onChange(v)} className="sr-only" />
          {Icon ? <Icon aria-hidden="true" variant={v === value ? "bold" : "linear"} className="size-6 shrink-0 text-ink" /> : null}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[15px] font-semibold text-ink">{title}</span>
            {badge ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-success">{badge}</span> : null}
          </span>
          {detail ? <span className="text-[13.5px] text-ink-muted">{detail}</span> : null}
        </label>
      ))}
    </div>
  );
}
