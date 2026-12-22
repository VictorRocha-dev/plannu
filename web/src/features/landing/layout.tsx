import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** The grid of the page: the header and every section share its two edges. */
export const WRAP = "mx-auto w-full max-w-[1360px] px-5 sm:px-8 min-[1800px]:max-w-[1600px]";

/** Sizes of the page, so no section makes up its own. */
export const TYPE = {
  h2: "text-[clamp(32px,3.7vw,52px)] leading-[1.06] font-semibold tracking-[-0.03em] text-balance",
  h3: "text-[clamp(25px,2.2vw,32px)] leading-[1.12] font-semibold tracking-[-0.025em] text-balance",
  lead: "text-[17px] leading-[1.55] text-pretty sm:text-[19px]",
  body: "text-[16.5px] leading-[1.6] text-pretty",
} as const;

/** Title and lead of a section, from the left edge of the grid. */
export function SectionHead({ id, title, lead, className, muted = "text-ink-muted" }: { id: string; title: string; lead?: ReactNode; className?: string; muted?: string }) {
  return (
    <div className={cx("max-w-[720px]", className)}>
      <h2 id={id} className={TYPE.h2}>
        {title}
      </h2>
      {lead ? <p className={cx(TYPE.lead, muted, "mt-4 max-w-[38rem]")}>{lead}</p> : null}
    </div>
  );
}
