import { cx } from "@/lib/cx";
import { AppScreen } from "./AppScreen";
import { SECTION_IDS, TOUR } from "./content";
import { SectionHead, TYPE, WRAP } from "./layout";
import { SCREENS } from "./screens";
import { transformOf } from "./tour-camera";
import { TourStage } from "./TourStage";

/**
 * The app up close, on navy. With room and motion it is one window pinned while a camera moves inside the real screens
 * (TourStage). On phones, with reduced motion or without JavaScript it is the same content as a plain sequence; landing.css
 * shows one of the two.
 */
export function Tour() {
  return (
    <section id={SECTION_IDS.features} aria-labelledby="tour-title" data-navy="" className="lp-tour relative pt-20 pb-20 sm:pt-28 sm:pb-28">
      <div className={WRAP}>
        <SectionHead id="tour-title" title={TOUR.title} lead={TOUR.lead} muted="text-(--lp-tour-muted)" />
      </div>

      <TourStage />

      {/* The class that hides it sits alone on this element: a display utility here would win over it. */}
      <div className="lp-tour-list">
        <ol className={cx(WRAP, "mt-14 grid gap-16")}>
          {TOUR.chapters.map((chapter) => (
          <li key={chapter.id} className="grid items-center gap-7 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-14">
            <div>
              <h3 className={TYPE.h3}>{chapter.title}</h3>
              <p className={cx(TYPE.body, "mt-3 text-(--lp-tour-muted)")}>{chapter.text}</p>
            </div>
            <div className="lp-window lp-window-phone mx-auto aspect-[390/460] w-full max-w-[340px] sm:hidden">
              <div style={{ transform: `translateY(${(-chapter.phoneTop / 844) * 100}%)` }}>
                <AppScreen image={SCREENS[chapter.id].phone} alt={chapter.alt} sizes="340px" />
              </div>
            </div>
            <div className="lp-window aspect-[1440/900] max-sm:hidden">
              <div className="absolute top-0 left-0 w-[200%] origin-top-left" style={{ transform: transformOf(chapter.shots[0]) }}>
                <AppScreen image={SCREENS[chapter.id].desktop} alt={chapter.alt} sizes="150vw" />
              </div>
            </div>
          </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
