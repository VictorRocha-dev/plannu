import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** White rounded block. */
export function Block({ title, actions, children, className, compact = false }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; compact?: boolean }) {
  return (
    <section className={cx("min-w-0 rounded-3xl border border-line bg-surface", compact ? "p-4" : "p-5 sm:p-7", className)}>
      {title ? (
        <header className={cx("flex items-center justify-between gap-3", compact ? "mb-3" : "mb-5")}>
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h2>
          {actions}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/** Label + big value with a colored bar on the left ("Saldo geral", "Faturas de Janeiro"). */
export function Highlight({ label, children, tone = "accent" }: { label: ReactNode; children: ReactNode; tone?: "accent" | "danger" }) {
  return (
    <div className={cx("border-l-[3px] pl-3.5", tone === "danger" ? "border-danger" : "border-highlight")}>
      <p className="flex items-center gap-1.5 text-[14px] text-ink-muted">{label}</p>
      <p className="mt-0.5 text-[24px] leading-8 font-semibold tracking-tight text-ink">{children}</p>
    </div>
  );
}
