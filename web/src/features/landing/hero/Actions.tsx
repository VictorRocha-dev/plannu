import { ArrowRightIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { MainButton } from "../CodeButton";
import { HERO, SECTION_IDS } from "../content";

/** The two buttons of the hero: the way to choose how to use Plannu, and a plain link to the live demo. */
export function Actions({ className }: { className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-center justify-center gap-3", className)}>
      <MainButton />
      <a href={`#${SECTION_IDS.demo}`} className={buttonClasses("secondary", "lg", "group gap-2")}>
        {HERO.demo}
        <ArrowRightIcon aria-hidden="true" className="size-[18px] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </a>
    </div>
  );
}
