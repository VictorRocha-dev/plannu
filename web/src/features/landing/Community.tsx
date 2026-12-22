import { cx } from "@/lib/cx";
import { CodeButton } from "./CodeButton";
import { COMMUNITY, SECTION_IDS } from "./content";
import { SectionHead, TYPE, WRAP } from "./layout";

/** The licence in plain words, who makes it and how to help. */
export function Community({ source }: { source: string | null }) {
  return (
    <section id={SECTION_IDS.community} aria-labelledby="community-title" className="scroll-mt-[72px] border-t border-line bg-surface-muted py-20 sm:py-24">
      <div className={cx(WRAP, "grid gap-x-20 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
        <div>
          <SectionHead id="community-title" title={COMMUNITY.title} />
          <CodeButton url={source} what="source" place="community" variant="secondary" size="md" className="mt-7" />
        </div>
        <div>
          <div className={cx(TYPE.lead, "grid gap-4 text-ink")}>
            {COMMUNITY.licence.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
          <p className={cx(TYPE.body, "mt-4 text-ink-muted")}>{COMMUNITY.made}</p>
          <ul className="mt-9 grid gap-6 border-t border-line-strong pt-7 sm:grid-cols-3">
            {COMMUNITY.ways.map((way) => (
              <li key={way.title}>
                <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{way.title}</h3>
                <p className="mt-1.5 text-[15px] leading-[1.5] text-pretty text-ink-muted">{way.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
