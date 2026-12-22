import type { ReactNode } from "react";
import type { IconType } from "@/components/icons";
import { panelClasses } from "@/components/layout/Page";
import { cx } from "@/lib/cx";

/** Card of one subject of the settings. */
export function Section({ title, description, icon: Glyph, children, className }: { title: string; description: string; icon: IconType; children: ReactNode; className?: string }) {
  return (
    <section className={cx(panelClasses, className)}>
      <header className="mb-6 flex items-center gap-4">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
          <Glyph variant="bold" className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] leading-6 font-semibold tracking-tight text-ink">{title}</h2>
          <p className="text-[14px] text-ink-muted">{description}</p>
        </div>
      </header>
      {children}
    </section>
  );
}
