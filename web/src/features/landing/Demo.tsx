import { DEMO, SECTION_IDS } from "./content";
import { DemoWindow } from "./DemoWindow";
import { TYPE, WRAP } from "./layout";
import { cx } from "@/lib/cx";
import { Perch } from "./yel/Perch";

/** The live demo: a centred title and one big window with the real app in it, cut by the end of the section. */
export function Demo({ demo }: { demo: string | null }) {
  return (
    <section id={SECTION_IDS.demo} aria-labelledby="demo-title" className="scroll-mt-[72px] overflow-hidden bg-(--lp-band-demo) pt-14 sm:pt-20">
      <div className={cx(WRAP, "text-center")}>
        <p className="text-[13px] font-semibold tracking-[0.14em] text-accent-text uppercase">{DEMO.eyebrow}</p>
        <h2 id="demo-title" className={cx(TYPE.h2, "mt-3")}>
          {DEMO.title}
        </h2>
        <p className={cx(TYPE.lead, "mx-auto mt-4 max-w-[40rem] text-ink-muted")}>{demo ? DEMO.lead : DEMO.soon}</p>
        <div className="relative mx-auto mt-[100px] max-w-[1080px]">
          <Perch id="demo" className="inset-x-6 bottom-full" size={72} start={0.7} hello="wave" wanders pace={85} />
          <DemoWindow demo={demo} />
          {demo ? (
            <p id="demo-about" className="sr-only">
              {DEMO.about}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
