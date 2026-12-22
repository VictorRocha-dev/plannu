import { ArrowRightIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { MainButton } from "../CodeButton";
import { HERO, SECTION_IDS } from "../content";

/** The two buttons of the hero: the way to choose how to use Plannu, and the live demo in a new tab (its section while there is no demo). */
export function Actions({ demo, className }: { demo: string | null; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-center justify-center gap-3", className)}>
      <MainButton />
      <a href={demo ?? `#${SECTION_IDS.demo}`} {...(demo ? { target: "_blank", rel: "noopener" } : {})} className={buttonClasses("secondary", "lg", "group gap-2")}>
        {HERO.demo}
        {demo ? <span className="sr-only"> (abre em outra aba)</span> : null}
        <ArrowRightIcon aria-hidden="true" className="size-[18px] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </a>
    </div>
  );
}
