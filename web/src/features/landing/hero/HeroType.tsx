import { HERO } from "../content";
import { WRAP } from "../layout";
import { Actions } from "./Actions";
import { LiveBudget } from "./LiveBudget";

/** Hero C: the headline is the product. A sentence with a live number in it, and the budget bar it comes from, as wide as the page. */
export function HeroType({ source }: { source: string | null }) {
  return (
    <section aria-labelledby="hero-title" className="lp-hero relative overflow-x-clip pt-[108px] pb-20 sm:pt-[132px] sm:pb-28">
      <LiveBudget>
        <div className={`${WRAP} flex flex-wrap items-end justify-between gap-x-16 gap-y-7`}>
          <p className="max-w-[35rem] text-[17px] leading-[1.55] text-pretty text-ink-muted sm:text-[20px]">{HERO.type.lead}</p>
          <Actions source={source} />
        </div>
      </LiveBudget>
    </section>
  );
}
