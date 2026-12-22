import { AppCrop } from "../AppCrop";
import { AppScreen } from "../AppScreen";
import { HERO } from "../content";
import { WRAP } from "../layout";
import { SCREENS } from "../screens";
import { Actions } from "./Actions";
import { Perch } from "../yel/Perch";
import { Depth, Layer } from "./Depth";

/** Hero A: the words on the left and the app leaving the page on the right, with two of its cards in front at true size. */
export function HeroBleed({ source }: { source: string | null }) {
  const copy = HERO.bleed;
  return (
    <section aria-labelledby="hero-title" className="lp-hero relative overflow-hidden lg:h-[min(100svh,960px)] lg:min-h-[700px]">
      <div aria-hidden="true" className="absolute top-[72px] right-0 bottom-10 left-[56%] rounded-l-[56px] bg-accent-soft max-lg:hidden" />
      <div className={`${WRAP} relative flex h-full items-center pt-[104px] lg:pt-[72px]`}>
        <div className="w-full lg:w-[41%] lg:pr-6">
          <h1 id="hero-title" className="text-[clamp(42px,5.1vw,84px)] leading-[1] font-semibold tracking-[-0.04em] text-balance text-ink">
            {copy.title}
          </h1>
          <p className="mt-6 max-w-[30rem] text-[17px] leading-[1.55] text-pretty text-ink-muted sm:text-[19px]">{copy.lead}</p>
          <Actions source={source} className="mt-8" />
        </div>
      </div>
      <Depth className="absolute top-[calc(50%+36px)] left-[46%] w-[1160px] -translate-y-1/2 max-lg:hidden min-[1800px]:w-[1320px]">
        <Layer depth={-5} rise={0}>
          <div className="lp-window">
            <AppScreen first image={SCREENS.overview.desktop} alt={HERO.screenAlt} sizes="(min-width: 1800px) 1320px, 1160px" />
          </div>
        </Layer>
        <Layer depth={13} rise={-46} className="absolute bottom-[-34px] left-[-76px]">
          <Perch id="hero" className="inset-x-3 bottom-full" size={66} start={0.2} hello="wave" wanders pace={70} />
          <AppCrop screen="budget" x={668} y={375} w={360} h={174} />
        </Layer>
        <Layer depth={24} rise={-96} className="absolute top-[250px] left-[calc(54vw-370px)]">
          <AppCrop screen="bill" x={317} y={183} w={290} h={341} />
        </Layer>
      </Depth>
      {/* Phones: the phone version of the app on the same soft field. */}
      <div className="relative mt-12 h-[430px] overflow-hidden rounded-t-[40px] bg-accent-soft lg:hidden">
        <div className="lp-window lp-window-phone absolute top-9 left-1/2 w-[290px] -translate-x-1/2">
          <AppScreen first image={SCREENS.overview.phone} alt={HERO.screenAlt} sizes="290px" />
        </div>
      </div>
    </section>
  );
}
