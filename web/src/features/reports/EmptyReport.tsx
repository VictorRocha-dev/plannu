import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Centered message with a drawn placeholder of the report above it. */
export function EmptyReport({ art, title, description }: { art: ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div aria-hidden="true" className="mb-6 flex h-[86px] items-end">
        {art}
      </div>
      <h2 className="text-[18px] font-semibold tracking-tight text-ink">{title}</h2>
      <p className="mt-1.5 max-w-[22rem] text-[15px] text-ink-muted">{description}</p>
    </div>
  );
}

const BAR_WIDTHS = ["w-44 bg-accent", "w-[134px] bg-support", "w-[94px] bg-line", "w-[58px] bg-line"];

/** Ranked list: categories and tags. */
export const ListArt = (
  <div className="flex w-44 flex-col gap-2.5">
    {BAR_WIDTHS.map((width) => (
      <span key={width} className={cx("h-3.5 rounded-full", width)} />
    ))}
  </div>
);
