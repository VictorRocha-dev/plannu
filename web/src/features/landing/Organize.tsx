import { SECTION_IDS } from "./content";
import { SectionHead, WRAP } from "./layout";
import { OrganizeStage } from "./OrganizeStage";
import { ORGANIZE } from "./organize-content";

/** A statement file goes in; the entries of the app come out, checked and categorized. */
export function Organize() {
  return (
    <section id={SECTION_IDS.organize} aria-labelledby="organize-title" className="overflow-x-clip py-14 sm:py-20">
      <div className={WRAP}>
        <SectionHead id="organize-title" title={ORGANIZE.title} lead={ORGANIZE.lead} className="lg:max-w-none" />
        <OrganizeStage />
      </div>
    </section>
  );
}
