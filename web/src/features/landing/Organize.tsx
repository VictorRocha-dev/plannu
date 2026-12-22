import { ORGANIZE, SECTION_IDS } from "./content";
import { SectionHead, WRAP } from "./layout";
import { OrganizeStage } from "./OrganizeStage";

/** The lines of a bank statement become entries of the app. */
export function Organize() {
  return (
    <section id={SECTION_IDS.organize} aria-labelledby="organize-title" className="overflow-x-clip py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead id="organize-title" title={ORGANIZE.title} lead={ORGANIZE.lead} />
        <OrganizeStage />
      </div>
    </section>
  );
}
