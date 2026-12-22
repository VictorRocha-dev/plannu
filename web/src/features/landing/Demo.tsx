import { AppScreen } from "./AppScreen";
import { CodeButton } from "./CodeButton";
import { DEMO, SECTION_IDS } from "./content";
import { SectionHead, WRAP } from "./layout";
import { SCREENS } from "./screens";
import { Perch } from "./yel/Perch";

/** One screen the page has not shown yet, cut by the end of the section, and the door to the live demo. */
export function Demo({ demo }: { demo: string | null }) {
  return (
    <section id={SECTION_IDS.demo} aria-labelledby="demo-title" className="overflow-hidden bg-accent-soft pt-20 sm:pt-28">
      <div className={WRAP}>
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
          <SectionHead id="demo-title" title={DEMO.title} lead={demo ? DEMO.lead : DEMO.soon} />
          <CodeButton url={demo} what="demo" place="demo" label={DEMO.cta} />
        </div>
        <div className="relative mt-24 h-[300px] sm:mt-28 sm:h-[460px] lg:h-[560px]">
          <Perch id="demo" className="inset-x-6 bottom-full" size={72} start={0.7} hello="wave" wanders pace={85} />
          <div className="lp-window rounded-b-none max-sm:hidden">
            <AppScreen image={SCREENS.transactions.desktop} alt={DEMO.alt} sizes="(min-width: 1800px) 1536px, 94vw" />
          </div>
          <div className="lp-window lp-window-phone mx-auto max-w-[330px] sm:hidden">
            <AppScreen image={SCREENS.overview.phone} alt="O Plannu no celular, com dados de exemplo." sizes="330px" />
          </div>
        </div>
      </div>
    </section>
  );
}
