import { HERO } from "../content";
import { WRAP } from "../layout";
import { Actions } from "./Actions";
import { Floater, FloatField } from "./Float";
import { BillCard, BudgetCard, DonutCard, TransactionsCard } from "./pieces";
import "./hero.css";

/**
 * The first screen: the headline, one sentence and two buttons, with pieces of the real app floating at both sides, tilted and
 * fading toward the text. Below 1280 px there is no room at the sides: two of the pieces sit below the buttons instead.
 */
export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-x-clip pt-[120px] pb-6 sm:pt-[140px] xl:pb-[110px]">
      <FloatField className="pointer-events-none absolute inset-0 max-xl:hidden">
        <div className="hero-side hero-side-left">
          <Floater depth={26} rise={-0.05} className="absolute top-[104px] left-[-30px]">
            <TransactionsCard className="-rotate-[5deg]" />
          </Floater>
          <Floater depth={44} rise={0.04} className="absolute top-[352px] left-[40px]">
            <DonutCard className="rotate-[3deg]" />
          </Floater>
        </div>
        <div className="hero-side hero-side-right">
          <Floater depth={34} rise={-0.04} className="absolute top-[100px] right-[-20px]">
            <BudgetCard className="rotate-[4deg]" />
          </Floater>
          <Floater depth={20} rise={0.05} className="absolute top-[350px] right-[40px]">
            <BillCard className="-rotate-[3deg]" />
          </Floater>
        </div>
      </FloatField>

      <div className={`${WRAP} relative z-10 text-center`}>
        <h1 id="hero-title" className="mx-auto max-w-[17ch] text-[clamp(40px,5.2vw,78px)] leading-[0.98] font-semibold tracking-[-0.04em] text-balance text-ink">
          {HERO.title}
        </h1>
        <p className="mx-auto mt-6 max-w-[38rem] text-[17px] leading-[1.55] text-balance text-ink-muted sm:text-[19px]">{HERO.lead}</p>
        <Actions className="mt-9" />
      </div>

      <div aria-hidden="true" className="hero-fan relative mt-12 h-[300px] w-full xl:hidden">
        <TransactionsCard className="absolute top-0 left-[max(12px,calc(50%-250px))] z-10 -rotate-[4deg]" />
        <BudgetCard className="absolute top-10 left-[calc(50%-20px)] rotate-[4deg]" />
      </div>
    </section>
  );
}
