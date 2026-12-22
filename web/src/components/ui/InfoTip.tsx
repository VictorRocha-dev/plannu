"use client";

import { InfoIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { Tooltip } from "./Tooltip";

/** Small "i" next to a label; the text shows on hover and focus and is the button's accessible name. */
export function InfoTip({ text, className }: { text: string; className?: string }) {
  return (
    <Tooltip content={text}>
      <button type="button" aria-label={text} className={cx("grid size-5 shrink-0 cursor-help place-items-center rounded-full text-ink-subtle hover:text-ink", className)}>
        <InfoIcon aria-hidden="true" className="size-[15px]" />
      </button>
    </Tooltip>
  );
}
