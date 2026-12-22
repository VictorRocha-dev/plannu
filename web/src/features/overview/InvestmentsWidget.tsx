import Link from "next/link";
import { YelActor } from "@/components/brand/YelActor";
import { ChevronRightIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import type { Portfolio } from "@/server/api/investments";
import { resultShare, signedMoney, signedPercent } from "../investments/text";
import { BigValue } from "./values";

type Props = { portfolio: Portfolio; hidden: boolean; compact: boolean };

/** What the investments are worth and what they earned, in a low card. Only shown when there is something invested. */
export function InvestmentsWidget({ portfolio, hidden, compact }: Props) {
  const { value_cents: value, cost_cents: cost, result_cents: result } = portfolio;
  const share = resultShare(result, cost);
  return (
    <section className={cx("flex min-w-0 items-center gap-3.5 rounded-3xl border border-line bg-surface", compact ? "px-4 py-3.5" : "px-5 py-4 sm:px-7 sm:py-5")}>
      <YelActor scene="grow" size={compact ? 52 : 64} />
      <div className="min-w-0 flex-1">
        <h2 className="text-[15.5px] leading-6 font-semibold tracking-tight text-ink">
          <Link href="/investimentos" className="inline-flex items-center gap-1 rounded-md hover:text-accent-text">
            Investimentos
            <ChevronRightIcon aria-hidden="true" className="size-4 text-ink-subtle" />
          </Link>
        </h2>
        <p className="text-[22px] leading-8 font-semibold tracking-tight whitespace-nowrap text-ink">
          <BigValue cents={value} hidden={hidden} />
        </p>
        <p className="num text-[13.5px] leading-5 text-ink-muted">
          Rendimento{" "}
          <strong className={cx("font-semibold", !hidden && result > 0 ? "text-success" : "text-ink")}>
            {hidden ? "R$ •••••" : signedMoney(result)}
            {share !== null && !hidden ? ` (${signedPercent(share)})` : ""}
          </strong>{" "}
          antes dos impostos
        </p>
      </div>
    </section>
  );
}
