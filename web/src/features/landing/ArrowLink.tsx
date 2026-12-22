import Link from "next/link";
import { ArrowUpRightIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { ctaFor } from "./links";

const LOOK = "group inline-flex items-center gap-2.5 rounded-lg text-[16px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus";
const ARROW = "grid size-7 place-items-center rounded-full bg-surface-raised text-ink-muted shadow-[inset_0_0_0_1px_var(--yv-border)] transition-[transform,color] duration-200 group-hover:text-ink motion-reduce:transition-none";

type Props = { label: string; className?: string } & (
  | { to: string }
  | { url: string | null; soon: string; hint: string; place: string }
);

/** A text link that ends in a round arrow. `to` stays on the site; `url` is outside, and while it does not exist it says so and goes nowhere. */
export function ArrowLink({ label, className, ...where }: Props) {
  if ("to" in where) {
    return (
      <Link href={where.to} className={cx(LOOK, className)}>
        {label}
        <span className={cx(ARROW, "group-hover:translate-x-0.5")}>
          <ArrowUpRightIcon aria-hidden="true" className="size-4" />
        </span>
      </Link>
    );
  }
  const cta = ctaFor(where.url);
  if (cta.kind === "link") {
    return (
      <a href={cta.href} target="_blank" rel="noopener noreferrer" className={cx(LOOK, className)} data-cta="source">
        {label}
        <span className={cx(ARROW, "group-hover:-translate-y-0.5 group-hover:translate-x-0.5")}>
          <ArrowUpRightIcon aria-hidden="true" className="size-4" />
        </span>
        <span className="sr-only"> (abre em outra aba)</span>
      </a>
    );
  }
  const hint = `soon-link-${where.place}`;
  return (
    <>
      <button type="button" aria-disabled="true" aria-describedby={hint} className={cx(LOOK, "cursor-not-allowed text-ink-muted underline decoration-dashed decoration-1 underline-offset-[6px]", className)} data-cta="source" data-soon="">
        {where.soon}
      </button>
      <span id={hint} className="sr-only">
        {where.hint}
      </span>
    </>
  );
}
