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

/** The height of the drawing: a slim band, slimmer still on a low window so the two cards fit in it. */
const BAND = "h-[136px] lg:[@media(max-height:800px)]:h-[112px]";
const AMOUNT = "text-[40px] leading-none font-semibold tracking-[-0.035em] text-ink";

/** An upright card: the drawing, the name, the price, a short list and the button. Its rows line up with the ones of the card beside it. */
function Card({ id, plan, art, by, price, children }: { id: string; plan: Plan; art: ReactNode; by?: ReactNode; price: ReactNode; children: ReactNode }) {
  return (
    <article
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 overflow-hidden rounded-[24px] border border-line bg-surface lg:row-span-6 lg:grid lg:grid-rows-subgrid lg:gap-0"
    >
      <div className={BAND}>{art}</div>
      <div className="px-5 pt-5 sm:px-7 lg:[@media(max-height:800px)]:pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <h3 id={`${id}-title`} className="text-[22px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">
            {plan.name}
          </h3>
          {by}
        </div>
        <p className="mt-1 text-[15px] leading-[1.45] text-pretty text-ink-muted">{plan.text}</p>
      </div>
      <div className="px-5 pt-5 sm:px-7 lg:[@media(max-height:800px)]:pt-3">{price}</div>
      <ul className="mx-5 mt-[18px] grid content-start gap-2 border-t border-line pt-[18px] sm:mx-7 lg:[@media(max-height:800px)]:mt-3 lg:[@media(max-height:800px)]:gap-1.5 lg:[@media(max-height:800px)]:pt-3">
        {plan.points.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-[15px] leading-[1.4] text-ink">
            <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-text" />
            {point}
          </li>
        ))}
      </ul>
      <p className="px-5 pt-4 text-[13.5px] leading-[1.45] text-pretty text-ink-muted sm:px-7 lg:[@media(max-height:800px)]:pt-3">{plan.note}</p>
      <div className="px-5 pt-5 pb-6 sm:px-7 lg:[@media(max-height:800px)]:pt-3 lg:[@media(max-height:800px)]:pb-4">{children}</div>
    </article>
  );
}

/** The two ways to use Plannu, side by side, and once what both have. */
export function Prices({ source }: { source: string | null }) {
  return (
    <section id={SECTION_IDS.prices} aria-labelledby="prices-title" className="pt-16 pb-16 sm:pt-[92px] sm:pb-20">
      <div className={WRAP}>
        <div className="mx-auto max-w-[1000px]">
          <div className="lg:[@media(max-height:800px)]:flex lg:[@media(max-height:800px)]:items-baseline lg:[@media(max-height:800px)]:justify-between">
            <h2 id="prices-title" className={cx(TYPE.h2, "lg:[@media(max-height:800px)]:text-[38px]")}>
              {PRICES.title}
            </h2>
            <p className={cx(TYPE.lead, "mt-2 text-ink-muted")}>{PRICES.lead}</p>
          </div>
          <div className="mt-6 grid gap-5 lg:grid-cols-2 lg:gap-y-0 lg:[@media(max-height:800px)]:mt-4">
            <Card
              id="no-nosso-servidor"
              plan={PRICES.cloud}
              art={<CloudArt />}
              by={
                <p className="flex items-center gap-2 text-[13px] text-ink-muted">
                  {PRICES.cloud.by}
                  <YelvoName width={50} />
                </p>
              }
              price={<CloudPrice amount={AMOUNT} />}
            >
              <Link href="/login" className={buttonClasses("primary", "md", "w-full")} data-cta="cloud">
                {PRICES.cloud.cta}
              </Link>
            </Card>
            <Card
              id="no-seu-servidor"
              plan={PRICES.self}
              art={<SelfArt />}
              price={
                <>
                  <p className={AMOUNT}>{PRICES.self.price}</p>
                  <p className="mt-2 text-[13.5px] text-ink-muted">{PRICES.self.under}</p>
                </>
              }
            >
              <CodeButton url={source} what="source" place="prices" variant="secondary" size="md" className="w-full" label={PRICES.self.cta} />
            </Card>
          </div>
          <h3 className="mt-5 text-[15px] font-semibold text-ink lg:[@media(max-height:800px)]:mt-3">{PRICES.both}</h3>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
            {PRICES.self.included.items.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[14px] leading-[1.45] text-ink-muted">
                <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-text" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
