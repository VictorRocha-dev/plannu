import { ChevronDownIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { FAQ, SECTION_IDS } from "./content";
import { SectionHead, WRAP } from "./layout";
import { Perch } from "./yel/Perch";

/** Native disclosures: they work without JavaScript and the browser's search finds what is inside. */
export function Faq() {
  return (
    <section id={SECTION_IDS.faq} aria-labelledby="faq-title" className="scroll-mt-[72px] py-14 sm:py-20">
      <div className={cx(WRAP, "grid gap-x-20 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
        <SectionHead id="faq-title" title={FAQ.title} lead={FAQ.lead} className="lg:sticky lg:top-28 lg:self-start" />
        <div className="relative rounded-3xl border border-line bg-surface">
          <Perch id="faq" className="inset-x-8 bottom-full max-lg:hidden" size={68} start={0.8} hello="look" wanders pace={80} />
          {FAQ.items.map(({ q, a }) => (
            <details key={q} name="faq" className="group border-line px-5 not-first-of-type:border-t sm:px-7">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3.5 text-[16px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <p className="max-w-[62ch] pb-4 text-[15.5px] leading-[1.6] text-pretty text-ink-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
