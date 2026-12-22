import type { ReactNode } from "react";
import { HeartIcon, LockIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { ArrowLink } from "./ArrowLink";
import { COMMUNITY, SECTION_IDS, SOURCE_SOON, SOURCE_SOON_HINT } from "./content";
import { TYPE, WRAP } from "./layout";
import { contributeLinks, OPEN } from "./open-content";
import { PublicArt } from "./PublicArt";
import { SecureArt } from "./SecureArt";
import { YelGrid } from "./YelGrid";
import "./open.css";

/** The open source section: what keeps an account safe, what the licence asks, and how anyone can help. */
export function Community({ source }: { source: string | null }) {
  const links = contributeLinks(source);
  return (
    <section id={SECTION_IDS.community} aria-labelledby="community-title" className="scroll-mt-[72px] border-t border-line bg-(--lp-band) py-14 sm:py-20">
      <div className={WRAP}>
        <h2 id="community-title" className="text-center text-[clamp(34px,4.4vw,60px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance text-ink">
          {OPEN.title.first}
          <span className="block text-ink-subtle">{OPEN.title.second}</span>
        </h2>
        <div className="mt-10 grid gap-x-8 gap-y-12 sm:mt-12 lg:grid-cols-3 xl:gap-x-12">
          <Column art={<SecureArt />} icon={<LockIcon size={20} aria-hidden="true" />} title={OPEN.secure.title} link={<ArrowLink to="/privacidade" label={OPEN.secure.link} />}>
            <p>{OPEN.secure.text}</p>
          </Column>
          <Column art={<YelGrid pill={OPEN.code.pill} alt={OPEN.code.alt} />} icon={<CodeGlyph />} title={OPEN.code.title} link={<ArrowLink url={source} soon={SOURCE_SOON} hint={SOURCE_SOON_HINT} place="source" label={OPEN.code.link} />}>
            {COMMUNITY.licence.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </Column>
          <Column art={<PublicArt guide={links?.guide ?? null} />} icon={<HeartIcon size={20} aria-hidden="true" />} title={OPEN.public.title} link={<ArrowLink url={links?.issues ?? null} soon={OPEN.public.soon} hint={OPEN.public.soonHint} place="issues" label={OPEN.public.link} />}>
            <p>{OPEN.public.text}</p>
            <p>{COMMUNITY.made}</p>
          </Column>
        </div>
      </div>
    </section>
  );
}

function Column({ art, icon, title, link, children }: { art: ReactNode; icon: ReactNode; title: string; link: ReactNode; children: ReactNode }) {
  return (
    <article className="items-center gap-x-10 sm:max-lg:grid sm:max-lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {art}
      <div>
        <span className="mt-6 grid size-10 place-items-center rounded-full border border-line-strong bg-surface text-ink sm:max-lg:mt-0">{icon}</span>
        <h3 className="mt-4 text-[18px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
        <div className={cx(TYPE.body, "mt-1.5 grid gap-2 text-[16px] text-ink-muted")}>{children}</div>
        <div className="mt-5">{link}</div>
      </div>
    </article>
  );
}

const CodeGlyph = () => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 6l-3 12" />
  </svg>
);
