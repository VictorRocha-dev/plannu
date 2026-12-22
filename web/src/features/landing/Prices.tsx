import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { CloudPrice } from "./CloudPrice";
import { CodeButton } from "./CodeButton";
import { PRICES, SECTION_IDS } from "./content";
import { TYPE, WRAP } from "./layout";
import { CloudArt, SelfArt } from "./PriceArt";
import { YelvoName } from "./YelvoLogo";

type Plan = typeof PRICES.cloud | typeof PRICES.self;

/** A wide, slim card: the drawing, what it is, and the price with its button. On a phone the three are stacked. */
function Card({ id, plan, art, by, children }: { id: string; plan: Plan; art: ReactNode; by?: ReactNode; children: ReactNode }) {
  return (
    <article
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-24 overflow-hidden rounded-[24px] border border-line bg-surface md:grid-cols-[270px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)_260px] xl:grid-cols-[290px_minmax(0,1fr)_280px]"
    >
      <div className="max-md:h-[132px] md:row-span-2 lg:row-span-1">{art}</div>
      <div className="flex flex-col justify-center p-5 sm:px-7 lg:py-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h3 id={`${id}-title`} className="text-[23px] leading-tight font-semibold tracking-[-0.02em] text-ink">
            {plan.name}
          </h3>
          {by}
        </div>
        <p className="mt-1 text-[15.5px] leading-[1.45] text-ink-muted">{plan.text}</p>
        <ul className="mt-3.5 grid gap-x-4 gap-y-2 xl:grid-cols-2">
          {plan.points.map((point) => (
            <li key={point} className="flex items-start gap-2 text-[14.5px] leading-[1.4] text-ink">
              <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-text" />
              {point}
            </li>
          ))}
        </ul>
        <p className="mt-3.5 text-[13.5px] leading-[1.45] text-pretty text-ink-muted">{plan.note}</p>
      </div>
      <div className="flex flex-col justify-center border-line p-5 max-lg:border-t sm:px-7 lg:my-5 lg:border-l lg:px-5 lg:py-0">{children}</div>
    </article>
  );
}

/** The two ways to use Plannu, one under the other, and once what both have. */
export function Prices({ source }: { source: string | null }) {
  return (
    <section id={SECTION_IDS.prices} aria-labelledby="prices-title" className="pt-16 pb-16 sm:pt-[92px] sm:pb-20">
      <div className={WRAP}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h2 id="prices-title" className={TYPE.h2}>
            {PRICES.title}
          </h2>
          <p className={cx(TYPE.lead, "text-ink-muted")}>{PRICES.lead}</p>
        </div>
        <div className="mt-6 grid gap-4 lg:auto-rows-fr">
          <Card
            id="no-nosso-servidor"
            plan={PRICES.cloud}
            art={<CloudArt />}
            by={
              <p className="flex items-center gap-2.5 text-[13.5px] sm:ml-auto text-ink-muted">
                {PRICES.cloud.by}
                <YelvoName width={80} />
              </p>
            }
          >
            <CloudPrice />
            <Link href="/login" className={buttonClasses("primary", "md", "mt-4 w-full")} data-cta="cloud">
              {PRICES.cloud.cta}
            </Link>
          </Card>
          <Card id="no-seu-servidor" plan={PRICES.self} art={<SelfArt />}>
            <p className="text-[34px] leading-none font-semibold tracking-[-0.035em] text-ink">{PRICES.self.price}</p>
            <p className="mt-1.5 text-[13px] text-ink-muted">{PRICES.self.under}</p>
            <CodeButton url={source} what="source" place="prices" variant="secondary" size="md" className="mt-4 w-full" label={PRICES.self.cta} />
          </Card>
        </div>
        <div className="mt-5 grid gap-x-8 gap-y-3 lg:grid-cols-[auto_minmax(0,1fr)]">
          <h3 className="text-[15px] font-semibold text-ink">{PRICES.both}</h3>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {PRICES.self.included.items.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[14.5px] leading-[1.5] text-ink-muted">
                <CheckIcon aria-hidden="true" className="mt-[3px] size-4 shrink-0 text-accent-text" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
