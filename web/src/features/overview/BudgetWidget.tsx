import Link from "next/link";
import { PartMark } from "@/components/finance/PartMark";
import { ChevronRightIcon } from "@/components/icons";
import { monthOf, type IsoDate } from "@/domain/dates";
import { cx } from "@/lib/cx";
import type { BudgetView } from "@/server/api/budget";
import { budgetHref, NONE_SLUG } from "../budget/links";
import { partText, pastTotalText, slicesOf } from "../budget/parts";
import { shortMoney } from "../reserve/status";
import { BudgetRing } from "./BudgetRing";
import { BigValue, money } from "./values";

const SHOWN_PARTS = 3;

/** What can still be spent this month, with the ring of the parts and the first ones. */
export function BudgetWidget({ budget, today, hidden, compact }: { budget: BudgetView; today: IsoDate; hidden: boolean; compact: boolean }) {
  const { available_cents: available, unplaced_cents: unplaced } = budget;
  const short = (cents: number) => (hidden ? money(cents, true) : shortMoney(cents));
  const slices = slicesOf(budget);
  // The ones past the limit come first: they are what is worth a look.
  const first = [...slices].sort((a, b) => Number(b.status.over_cents > 0) - Number(a.status.over_cents > 0)).slice(0, SHOWN_PARTS);
  return (
    <section className={cx("@container min-w-0 rounded-3xl border border-line bg-surface", compact ? "px-4 py-3.5" : "px-5 py-4 sm:px-7 sm:py-5")}>
      <div className={cx("flex h-full flex-col justify-between @4xl:flex-row @4xl:items-center @4xl:gap-10", compact ? "gap-2.5" : "gap-3.5")}>
        <div className="flex items-center gap-4 @lg:gap-6">
          <BudgetRing budget={budget} size={compact ? 88 : 104} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15.5px] leading-6 font-semibold tracking-tight text-ink">
              <Link href="/orcamento" className="relative inline-flex items-center gap-1 rounded-md after:absolute after:-inset-2.5 hover:text-accent-text">
                Orçamento
                <ChevronRightIcon aria-hidden="true" className="size-4 text-ink-subtle" />
              </Link>
            </h2>
            {available < 0 ? (
              <p className="num text-[14.5px] leading-6 text-ink">{pastTotalText(short(-available))}</p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] leading-5 text-ink-muted">
                Resta no orçamento
                <span className="text-[22px] leading-8 font-semibold tracking-tight whitespace-nowrap text-ink">
                  <BigValue cents={available} hidden={hidden} />
                </span>
              </p>
            )}
            {unplaced > 0 ? (
              <Link href={budgetHref(monthOf(today), today, NONE_SLUG)} className="num inline-flex items-center gap-1 max-sm:min-h-11 rounded-md text-[13.5px] leading-5 font-semibold text-accent-text hover:underline">
                {short(unplaced)} ainda sem parte
                <ChevronRightIcon aria-hidden="true" className="size-3.5" />
              </Link>
            ) : null}
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-x-2 gap-y-2.5 @sm:gap-x-4 @sm:grid-cols-[repeat(2,minmax(0,1fr))_auto] @min-[36rem]:grid-cols-[repeat(3,minmax(0,1fr))_auto] @4xl:flex-1 @4xl:border-l @4xl:border-line @4xl:pl-10">
          {first.map(({ id, icon, color, name, kind, status }, i) => (
            <li key={id ?? "free"} className={cx("flex min-w-0 items-center gap-2", i === SHOWN_PARTS - 1 && "@sm:@max-[36rem]:hidden")}>
              <PartMark icon={icon} color={color} size={28} />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] leading-5 font-medium text-ink">{name}</span>
                <span className="num block text-[13px] leading-5 text-ink-muted">{partText(kind, status, short)}</span>
              </span>
            </li>
          ))}
          {slices.length > SHOWN_PARTS ? (
            <li className="flex items-center">
              <Link href="/orcamento" className="inline-flex min-h-11 items-center gap-1 rounded-md text-[13.5px] font-semibold text-ink hover:text-accent-text">
                Ver tudo
                <ChevronRightIcon aria-hidden="true" className="size-3.5" />
              </Link>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
