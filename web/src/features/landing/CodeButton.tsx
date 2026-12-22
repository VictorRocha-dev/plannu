import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/Button";
import { ArrowUpRightIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { DEMO_SOON, DEMO_SOON_HINT, MAIN_CTA, SECTION_IDS, SOURCE_SOON, SOURCE_SOON_HINT } from "./content";
import { ctaFor } from "./links";
import { GithubMark } from "./GithubMark";

type Props = {
  /** The address, or null while it does not exist (the button then says so and has no destination). */
  url: string | null;
  /** Which of the two buttons this is. */
  what: "source" | "demo";
  /** Unique per place on the page: names the hint that explains the disabled state. */
  place: string;
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** Hides the trailing arrow. */
  quiet?: boolean;
};

const COPY = {
  source: { label: "Ver no GitHub", soon: SOURCE_SOON, hint: SOURCE_SOON_HINT },
  demo: { label: "Abrir a demo", soon: DEMO_SOON, hint: DEMO_SOON_HINT },
} as const;

/**
 * "Ver no GitHub" / "Abrir a demo". With an address it is a link that opens in a new tab. Without one it stays visible,
 * says "Código em breve" / "Demo em breve" and goes nowhere: a button that cannot be activated, still reachable by keyboard
 * and read out with its explanation, never a link to nothing.
 */
export function CodeButton({ url, what, place, label, variant = "primary", size = "lg", className, quiet = false }: Props) {
  const copy = COPY[what];
  const cta = ctaFor(url);
  const icon = what === "source" ? <GithubMark size={size === "sm" ? 17 : 20} /> : null;
  if (cta.kind === "link") {
    return (
      <a href={cta.href} target="_blank" rel="noopener noreferrer" className={buttonClasses(variant, size, cx("group gap-2.5", className))} data-cta={what}>
        {icon}
        {label ?? copy.label}
        {quiet ? null : <ArrowUpRightIcon aria-hidden="true" className="size-[18px] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" />}
        <span className="sr-only"> (abre em outra aba)</span>
      </a>
    );
  }
  const hint = `soon-${what}-${place}`;
  return (
    <>
      <button type="button" aria-disabled="true" aria-describedby={hint} className={buttonClasses("secondary", size, cx("cursor-not-allowed gap-2.5 border-dashed text-ink-muted hover:border-line hover:bg-surface", className))} data-cta={what} data-soon="">
        {icon}
        {copy.soon}
      </button>
      <span id={hint} className="sr-only">
        {copy.hint}
      </span>
    </>
  );
}

/** The main button of the page: it scrolls to the two ways of using Plannu. */
export function MainButton({ className, size = "lg", label = MAIN_CTA }: { className?: string; size?: ButtonSize; label?: string }) {
  return (
    <a href={`#${SECTION_IDS.prices}`} className={buttonClasses("primary", size, cx("group gap-2", className))} data-cta="prices">
      {label}
      <ArrowDownIcon />
    </a>
  );
}

/** The GitHub mark alone, beside the main button. Without an address it is a quiet disabled button that says why. */
export function GithubIconLink({ url, place, className }: { url: string | null; place: string; className?: string }) {
  const box = cx("grid size-10 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus", className);
  const cta = ctaFor(url);
  if (cta.kind === "link") {
    return (
      <a href={cta.href} target="_blank" rel="noopener noreferrer" aria-label="Código no GitHub (abre em outra aba)" title="Código no GitHub" className={box} data-cta="source">
        <GithubMark size={22} />
      </a>
    );
  }
  return (
    <button type="button" aria-disabled="true" aria-label={`${SOURCE_SOON}. ${SOURCE_SOON_HINT}`} title={SOURCE_SOON} className={cx(box, "cursor-not-allowed opacity-60")} data-cta="source" data-soon="" data-place={place}>
      <GithubMark size={22} />
    </button>
  );
}

function ArrowDownIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-200 group-hover:translate-y-0.5 motion-reduce:transition-none">
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  );
}
