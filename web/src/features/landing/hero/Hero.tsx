import { HERO } from "../content";
import { WRAP } from "../layout";
import { Actions } from "./Actions";
import { Floater, FloatField } from "./Float";
import { BillCard, BudgetCard, DonutCard, TransactionsCard } from "./pieces";
import "./hero.css";

/**
 * The first screen: the headline, one sentence and two buttons near the middle of the window, with pieces of the real app floating
 * at both sides. Below 1280 px there is no room at the sides: two of the pieces sit below the buttons instead.
 */
export function Hero({ demo }: { demo: string | null }) {
  return (
    <section aria-labelledby="hero-title" className="hero relative overflow-x-clip">
      <FloatField className="pointer-events-none absolute inset-0 max-xl:hidden">
        <div className="hero-side hero-side-left">
          <Floater depth={26} rise={-0.05} className="absolute top-0 left-0">
            <TransactionsCard className="-rotate-[4deg]" />
          </Floater>
          <Floater depth={44} rise={0.04} className="absolute top-[312px] left-[62px]">
            <DonutCard className="rotate-[3deg]" />
          </Floater>
        </div>
        <div className="hero-side hero-side-right">
          <Floater depth={34} rise={-0.04} className="absolute top-0 right-0">
            <BudgetCard className="rotate-[4deg]" />
          </Floater>
          <Floater depth={20} rise={0.05} className="absolute top-[250px] right-[26px]">
            <BillCard className="-rotate-[3deg]" />
          </Floater>
        </div>
      </FloatField>

      <div className={`${WRAP} hero-text relative z-10 text-center`}>
        <h1 id="hero-title" className="mx-auto max-w-[9.4em] text-[clamp(38px,5vw,72px)] leading-[0.99] font-semibold tracking-[-0.04em] text-balance text-ink">
          {HERO.title}
        </h1>
        <p className="mx-auto mt-5 max-w-[35rem] text-[17px] leading-[1.55] text-balance text-ink-muted sm:text-[18px]">{HERO.lead}</p>
        <Actions demo={demo} className="mt-7 sm:mt-8" />
      </div>

      <div aria-hidden="true" className="hero-fan relative h-[300px] w-full xl:hidden">
        <TransactionsCard className="absolute top-3 left-[max(12px,calc(50%-250px))] z-10 -rotate-[4deg]" />
        <BudgetCard className="absolute top-12 left-[calc(50%-20px)] rotate-[4deg]" />
      </div>
    </section>
  );
}
