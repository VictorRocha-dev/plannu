import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { BRAND_LABEL, type CardBrand } from "../card";

// The brand of the card as a little card of its own (38 x 24). Each one brings its background, so it reads the same on the light
// field, on the dark one and on the navy card. Visa, American Express and Diners come from Simple Icons (CC0); the rest is drawn here.
// The marks belong to their owners and only say which card was typed.

type Known = Exclude<CardBrand, "unknown">;

const VISA =
  "M9.112 8.262L5.97 15.758H3.92L2.374 9.775c-.094-.368-.175-.503-.461-.658C1.447 8.864.677 8.627 0 8.479l.046-.217h3.3a.904.904 0 01.894.764l.817 4.338 2.018-5.102zm8.033 5.049c.008-1.979-2.736-2.088-2.717-2.972.006-.269.262-.555.822-.628a3.66 3.66 0 011.913.336l.34-1.59a5.207 5.207 0 00-1.814-.333c-1.917 0-3.266 1.02-3.278 2.479-.012 1.079.963 1.68 1.698 2.04.756.367 1.01.603 1.006.931-.005.504-.602.725-1.16.734-.975.015-1.54-.263-1.992-.473l-.351 1.642c.453.208 1.289.39 2.156.398 2.037 0 3.37-1.006 3.377-2.564m5.061 2.447H24l-1.565-7.496h-1.656a.883.883 0 00-.826.55l-2.909 6.946h2.036l.405-1.12h2.488zm-2.163-2.656l1.02-2.815.588 2.815zm-8.16-4.84l-1.603 7.496H8.34l1.605-7.496z";

/** One letter of "AMEX" in a 6 x 7 box, in strokes. */
const AMEX = ["M0 7 2.6 0h.8L6 7M1.2 4.7h3.6", "M0 7V0l3 4.2L6 0v7", "M5.4 0H0v7h5.4M0 3.5h4.6", "M0 0l5.6 7M5.6 0 0 7"];
const AMEX_AT = [4.3, 12.1, 20.6, 27.9];

const ART: Record<Known, { tile: string; art: ReactNode }> = {
  visa: { tile: "#fff", art: <path fill="#1434cb" transform="translate(19 12) scale(1.18) translate(-12 -12)" d={VISA} /> },
  mastercard: {
    tile: "#fff",
    art: (
      <>
        <circle cx="14.6" cy="12" r="7.2" fill="#eb001b" />
        <circle cx="23.4" cy="12" r="7.2" fill="#f79e1b" />
        <path fill="#ff5f00" d="M19 6.3a7.2 7.2 0 0 1 0 11.4 7.2 7.2 0 0 1 0-11.4Z" />
      </>
    ),
  },
  amex: {
    tile: "#016fd0",
    art: (
      <g fill="none" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round">
        {AMEX.map((d, i) => (
          <path key={d} d={d} transform={`translate(${AMEX_AT[i]} 8.5)`} />
        ))}
      </g>
    ),
  },
  elo: {
    tile: "#000",
    art: (
      <g fill="none" strokeWidth="2.5">
        <path stroke="#ffcb05" d="M7.35 7.62A4.6 4.6 0 0 1 13.4 11.07" />
        <path stroke="#ef4123" d="M13.4 12.93A4.6 4.6 0 0 1 7.35 16.38" />
        <path stroke="#00a4e0" d="M5.85 15.45A4.6 4.6 0 0 1 5.85 8.55" />
        <g stroke="#fff" strokeWidth="1.6" strokeLinecap="butt">
          <path d="M17.7 14.2 23.4 11.5A3.05 3.05 0 1 0 22.7 14.9" />
          <path d="M26 5.8v8.1c0 1 .4 1.5 1.5 1.8" />
          <circle cx="31.6" cy="12.8" r="3.05" />
        </g>
      </g>
    ),
  },
  hipercard: {
    tile: "#b3131b",
    art: (
      <text x="19" y="14.6" textAnchor="middle" fill="#fff" fontSize="7.4" fontWeight="800" fontStyle="italic" textLength="32" lengthAdjust="spacingAndGlyphs">
        Hipercard
      </text>
    ),
  },
  diners: {
    tile: "#fff",
    art: (
      <>
        <circle cx="19" cy="12" r="8.4" fill="#004c97" />
        <circle cx="19" cy="12" r="6.6" fill="#fff" />
        <path fill="#004c97" d="M17.6 6.9a5.3 5.3 0 0 0 0 10.2ZM20.4 6.9a5.3 5.3 0 0 1 0 10.2Z" />
      </>
    ),
  },
};

/** The brand's picture, with its name for screen readers. Nothing while the brand is not known. */
export function CardBrandMark({ brand, className, decorative = false }: { brand: CardBrand; className?: string; decorative?: boolean }) {
  if (brand === "unknown") return null;
  const { tile, art } = ART[brand];
  return (
    <svg viewBox="0 0 38 24" className={cx("h-6 w-[38px] shrink-0", className)} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": BRAND_LABEL[brand] })}>
      <rect x=".5" y=".5" width="37" height="23" rx="4.5" fill={tile} stroke="#0b1535" strokeOpacity=".16" />
      {art}
    </svg>
  );
}
