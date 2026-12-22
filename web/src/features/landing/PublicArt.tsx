import { BODY } from "@/components/brand/Yel";
import { HeartIcon } from "@/components/icons";
import { ctaFor } from "./links";
import { OPEN } from "./open-content";

/** A pattern of small Yel marks that fades at the edges, and the pill that says how to help. */
export function PublicArt({ guide }: { guide: string | null }) {
  const cta = ctaFor(guide);
  const inside = (
    <>
      <HeartIcon size={20} aria-hidden="true" className="text-accent-text" />
      {cta.kind === "link" ? OPEN.public.pill : OPEN.public.soon}
    </>
  );
  return (
    <div className="lp-art lp-art-marks relative mx-auto aspect-square w-full max-w-[400px]">
      <svg className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <pattern id="lp-yel-marks" width="76" height="68" patternUnits="userSpaceOnUse">
            <path d={BODY} className="fill-line-strong" transform="translate(2 2) scale(0.2)" />
            <path d={BODY} className="fill-line-strong" transform="translate(40 36) scale(0.2)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#lp-yel-marks)" />
      </svg>
      {cta.kind === "link" ? (
        <a href={cta.href} target="_blank" rel="noopener noreferrer" className="lp-pill lp-pill-link absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" data-cta="source">
          {inside}
          <span className="sr-only"> (abre em outra aba)</span>
        </a>
      ) : (
        <p className="lp-pill absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-ink-muted" data-soon="">
          {inside}
        </p>
      )}
    </div>
  );
}
