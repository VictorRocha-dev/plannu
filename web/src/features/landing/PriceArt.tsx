import type { ReactNode } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { GithubMark } from "./GithubMark";

// The two drawings of the price cards, in the units and the shapes of YelActor (rounded blocks, no outlines): Yel is 176 units
// tall and his feet are at 168. He stands still, breathes and blinks, as everywhere in the app; the second one says hello once.

const GROUND = 168;

function Panel({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div aria-hidden="true" className={`flex h-full items-center justify-center overflow-hidden px-3 pt-2.5 pb-2 ${className}`}>
      <svg viewBox="30 24 360 156" className="h-full max-h-[186px] w-full overflow-visible">
        {children}
      </svg>
    </div>
  );
}

/** One unit of the rack: a light, a second one off, and a vent. */
function Unit({ y }: { y: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <rect width="132" height="36" rx="10" fill="#8ea4f0" />
      <rect x="8" y="8" width="116" height="20" rx="6" fill="#ffffff" />
      <circle cx="21" cy="18" r="4" fill="#f06424" />
      <circle cx="34" cy="18" r="4" fill="#aebdf3" />
      <rect x="70" y="15" width="44" height="6" rx="3" fill="#aebdf3" />
    </g>
  );
}

/** Plannu Cloud: Yel beside our server. The navy and the blues are the ones of the logo. */
export function CloudArt() {
  return (
    <Panel className="bg-[#101e4c]">
      <rect x="40" y={GROUND} width="340" height="5" rx="2.5" fill="#26387a" />
      <g transform="translate(42 0)">
        <YelActor scene="explain" size={176} />
      </g>
      <g transform="translate(218 44)">
        <rect x="16" y="112" width="16" height="12" fill="#5c74d6" />
        <rect x="100" y="112" width="16" height="12" fill="#5c74d6" />
        {[0, 40, 80].map((y) => (
          <Unit key={y} y={y} />
        ))}
      </g>
    </Panel>
  );
}

/** At home: Yel beside a computer with the GitHub mark on the screen. The mark keeps its shape and its own dark color. */
export function SelfArt() {
  return (
    <Panel className="bg-surface-muted">
      <rect x="40" y={GROUND} width="340" height="5" rx="2.5" className="fill-line-strong" />
      <g transform="translate(42 0)">
        <YelActor scene="wave" size={176} />
      </g>
      <g transform="translate(212 34)">
        <rect x="58" y="104" width="32" height="24" fill="#5c74d6" />
        <rect x="36" y="124" width="76" height="10" rx="5" fill="#5c74d6" />
        <rect width="148" height="108" rx="16" fill="#8ea4f0" />
        <rect x="10" y="10" width="128" height="88" rx="8" fill="#ffffff" />
        <g transform="translate(44 24)" className="text-[#1f2328]">
          <GithubMark size={60} />
        </g>
      </g>
    </Panel>
  );
}
