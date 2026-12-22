import type { ReactNode } from "react";
import { CircleAlertIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import type { Level } from "./limits";

// Small pieces the three sections share. Cards and tones are the product's own; no new style.

/** A section card: a title (with an optional note beside it) and the content. */
export function Panel({ title, note, children, className, id }: { title: string; note?: ReactNode; children: ReactNode; className?: string; id: string }) {
  return (
    <section aria-labelledby={id} className={cx("min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-6", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-[16px] font-bold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        {note ? <p className="text-[13px] text-ink-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** One number with its name, in the muted tile of the subscription page. */
export function Stat({ label, value, hint, tone = "plain", className }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "plain" | "accent"; className?: string }) {
  return (
    <div className={cx("min-w-0 rounded-2xl px-4 py-3.5", tone === "accent" ? "bg-accent-soft" : "bg-surface-muted", className)}>
      <dt className={cx("text-[13px]", tone === "accent" ? "text-accent-text" : "text-ink-muted")}>{label}</dt>
      <dd className="num mt-0.5 text-[24px] leading-8 font-semibold tracking-tight text-ink">{value}</dd>
      {hint ? <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{hint}</p> : null}
    </div>
  );
}

const LEVEL_TEXT: Record<Exclude<Level, "ok">, { text: string; tone: "signal" | "danger" }> = {
  warn: { text: "Perto do limite", tone: "signal" },
  danger: { text: "No limite", tone: "danger" },
};

/** Says in words (and with an icon) that a number is near its limit; nothing when it is fine. */
export function LevelTag({ level }: { level: Level }) {
  if (level === "ok") return null;
  const { text, tone } = LEVEL_TEXT[level];
  return (
    <span className={cx("inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold whitespace-nowrap", tone === "danger" ? "bg-danger-soft text-danger" : "bg-signal-soft text-signal-text")}>
      <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {text}
    </span>
  );
}

const FILL: Record<Level, string> = { ok: "bg-support", warn: "bg-signal", danger: "bg-danger" };

/** A bar of how much of something is used. The label and the value are the reading; the bar only draws it. */
export function Meter({ label, share, value, level }: { label: string; share: number | null; value: ReactNode; level: Level }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="text-ink-muted">{label}</span>
        <span className="num font-semibold text-ink">{value}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share === null ? undefined : Math.round(share * 100)}
        aria-valuetext={share === null ? "Sem informação" : undefined}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        {share === null ? null : <div className={cx("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", FILL[level])} style={{ width: `${Math.max(share * 100, share > 0 ? 2 : 0)}%` }} />}
      </div>
    </div>
  );
}
