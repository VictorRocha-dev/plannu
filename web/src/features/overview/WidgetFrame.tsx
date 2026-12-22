import { useId, type ReactNode } from "react";
import { Block } from "@/components/common/Card";
import { ChevronUpIcon } from "@/components/icons";
import { cx } from "@/lib/cx";

/** Held by the page, because the columns depend on it. */
export type Fold = { open: boolean; onToggle: () => void; /** Grows to the end of its column, so both end together. */ grow: boolean };

/** Card of the home that folds to its title. */
export function WidgetFrame({ title, fold: { open, onToggle, grow }, compact, children }: { title: string; fold: Fold; compact: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <Block
      title={<span id={id}>{title}</span>}
      compact={compact}
      className={cx(!open && "[&>header]:mb-0", grow && "lg:flex lg:grow lg:flex-col")}
      actions={
        <button
          type="button"
          aria-label={open ? "Recolher" : "Expandir"}
          aria-describedby={id}
          aria-expanded={open}
          onClick={onToggle}
          className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink max-sm:-mr-2 max-sm:size-11"
        >
          <ChevronUpIcon aria-hidden="true" className={cx("size-5 transition-transform", !open && "rotate-180")} />
        </button>
      }
    >
      {open ? children : null}
    </Block>
  );
}
