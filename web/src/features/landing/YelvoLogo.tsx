import { cx } from "@/lib/cx";

// The logo of Yelvo, who makes Plannu. The files are the official ones of the brand kit, copied as they are: never redraw or
// recolor them. Smallest widths of the manual: 80 px for the name, 140 px with Yel. Around it, free space of half an "o".

type File = { file: string; ratio: number };
const SIGNATURE: File = { file: "/brand/yelvo-horizontal-inverse.svg", ratio: 645.285 / 168.1 };
const NAME: File = { file: "/brand/yelvo-wordmark-forest.svg", ratio: 432.235 / 160.975 };
const NAME_WHITE: File = { ...NAME, file: "/brand/yelvo-wordmark-white.svg" };

function Picture({ file, ratio, width, className }: File & { width: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local SVG has nothing to optimize
  return <img src={file} alt="Yelvo" width={width} height={Math.round(width / ratio)} className={cx("shrink-0", className)} />;
}

/** Yel and the name, for a dark background. */
export const YelvoSignature = ({ width }: { width: number }) => <Picture {...SIGNATURE} width={width} />;

/** The name alone, for small places: forest on the light theme, white on the dark one. */
export const YelvoName = ({ width }: { width: number }) => (
  <>
    <Picture {...NAME} width={width} className="dark:hidden" />
    <Picture {...NAME_WHITE} width={width} className="hidden dark:block" />
  </>
);
