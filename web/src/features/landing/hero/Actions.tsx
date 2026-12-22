import { cx } from "@/lib/cx";
import { MainButton } from "../CodeButton";
import { HERO } from "../content";
import { GithubMark } from "../GithubMark";
import { ctaFor } from "../links";

/** The main button and the quiet link to the code, the same in every hero. */
export function Actions({ source, className }: { source: string | null; className?: string }) {
  const code = ctaFor(source);
  const quiet = "inline-flex items-center gap-2.5 py-2 text-[15.5px] font-medium text-ink-muted";
  return (
    <div className={cx("flex flex-wrap items-center gap-x-7 gap-y-2", className)}>
      <MainButton />
      {code.kind === "link" ? (
        <a href={code.href} target="_blank" rel="noopener noreferrer" className={cx(quiet, "rounded-lg hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus")} data-cta="source">
          <GithubMark size={20} />
          {HERO.openSource}
          <span className="sr-only"> (abre em outra aba)</span>
        </a>
      ) : (
        <p className={quiet} data-soon="">
          <GithubMark size={20} />
          {HERO.soon}
        </p>
      )}
    </div>
  );
}
