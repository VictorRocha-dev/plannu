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

type Plan = typeof PRICES.cloud | typeof PRICES.self;

function List({ title, items, columns = false }: { title: string; items: readonly string[]; columns?: boolean }) {
  return (
    <div className="mt-4">
      <h4 className="text-[14px] font-semibold text-ink">{title}</h4>
      <ul className={cx("mt-2 grid gap-x-5 gap-y-1.5", columns && "sm:grid-cols-2")}>
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-[14px] leading-[1.4] text-ink-muted">
            <CheckIcon aria-hidden="true" className="mt-px size-4 shrink-0 text-accent-text" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ id, plan, art, price, action }: { id: string; plan: Plan; art: ReactNode; price: ReactNode; action: ReactNode }) {
  return (
    <article id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col overflow-hidden rounded-[24px] border border-line bg-surface">
      {art}
      <div className="flex flex-1 flex-col p-5 sm:px-7 sm:pt-5 sm:pb-5">
        <h3 id={`${id}-title`} className="text-[21px] leading-tight font-semibold tracking-[-0.02em] text-ink">
          {plan.name}
        </h3>
        <p className="mt-1 text-[14.5px] text-ink-muted">{plan.text}</p>
        <div className="mt-3.5 flex min-h-[56px] flex-col justify-center">{price}</div>
        <div className="mt-3.5">{action}</div>
        <List title={plan.included.title} items={plan.included.items} columns />
        <List title={plan.more.title} items={plan.more.items} />
        <div className="mt-auto pt-4">
          <p className="border-t border-line pt-3 text-[13.5px] leading-[1.45] text-pretty text-ink-muted">{plan.note}</p>
        </div>
      </div>
    </article>
  );
}

/** The two ways to use Plannu, with the same size and care. */
export function Prices({ source }: { source: string | null }) {
  return (
    <section id={SECTION_IDS.prices} aria-labelledby="prices-title" className="pt-20 pb-20 sm:pt-[92px] sm:pb-24">
      <div className={WRAP}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h2 id="prices-title" className={TYPE.h2}>
            {PRICES.title}
          </h2>
          <p className={cx(TYPE.lead, "text-ink-muted")}>{PRICES.lead}</p>
        </div>
        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          <Card
            id="no-nosso-servidor"
            plan={PRICES.cloud}
            art={<CloudArt />}
            price={<CloudPrice />}
            action={
              <Link href="/login" className={buttonClasses("primary", "md", "w-full")} data-cta="cloud">
                {PRICES.cloud.cta}
              </Link>
            }
          />
          <Card
            id="no-seu-servidor"
            plan={PRICES.self}
            art={<SelfArt />}
            price={
              <>
                <p className="text-[34px] leading-none font-semibold tracking-[-0.035em] text-ink">{PRICES.self.price}</p>
                <p className="mt-1.5 text-[13.5px] text-ink-muted">{PRICES.self.under}</p>
              </>
            }
            action={<CodeButton url={source} what="source" place="prices" variant="secondary" size="md" className="w-full" label={PRICES.self.cta} />} />
        </div>
      </div>
    </section>
  );
}
