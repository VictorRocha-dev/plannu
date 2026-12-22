import { AppScreen } from "../AppScreen";
import { HERO } from "../content";
import { WRAP } from "../layout";
import { SCREENS, type Themed } from "../screens";
import { Actions } from "./Actions";
import { Perch } from "../yel/Perch";
import { Depth, Layer } from "./Depth";

/** Hero B: a dark stage in both themes. The laptop opens once, the light comes from its screen, and the phone steps in front. */
export function HeroStage({ source }: { source: string | null }) {
  const copy = HERO.stage;
  // Always the light theme of the app: the screen is what lights the stage.
  const lit = ({ light }: Themed): Themed => ({ light, dark: light });
  return (
    <section aria-labelledby="hero-title" data-navy="" className="lp-hero lp-stage dark relative overflow-hidden pt-[112px] pb-20 text-ink sm:pt-[128px] sm:pb-28">
      <div className={`${WRAP} relative z-10 text-center`}>
        <h1 id="hero-title" className="mx-auto max-w-[15ch] text-[clamp(40px,5vw,76px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">
          {copy.title}
        </h1>
        <p className="mx-auto mt-5 max-w-[38rem] text-[17px] leading-[1.55] text-balance text-ink-muted sm:text-[19px]">{copy.lead}</p>
        <Actions source={source} className="mt-7 justify-center" />
      </div>
      <Depth className="relative mx-auto mt-12 w-[min(900px,88vw)] max-sm:h-[460px] sm:mt-[76px]">
        <div aria-hidden="true" className="lp-stage-light" />
        <Layer depth={-4} rise={0} className="lp-laptop max-sm:hidden">
          <Perch id="hero" className="right-[1%] bottom-full w-[21%] max-lg:hidden" size={60} start={0.5} hello="wave" wanders pace={70} />
          <div className="lp-lid">
            <div className="lp-window rounded-[10px]">
              <AppScreen first image={lit(SCREENS.overview.desktop)} alt={HERO.screenAlt} sizes="(min-width: 1024px) 880px, 86vw" />
            </div>
          </div>
          <div aria-hidden="true" className="lp-base" />
        </Layer>
        <Layer depth={16} rise={-60} className="absolute z-10 max-sm:inset-x-0 max-sm:top-0 max-sm:mx-auto max-sm:w-[270px] sm:right-[-7%] sm:bottom-[-34px] sm:w-[24%]">
          <div className="lp-phone">
            <div className="lp-window rounded-[inherit]">
              <AppScreen first image={lit(SCREENS.bill.phone)} alt="O Plannu no celular, na fatura de um cartão." sizes="270px" />
            </div>
          </div>
        </Layer>
      </Depth>
    </section>
  );
}
