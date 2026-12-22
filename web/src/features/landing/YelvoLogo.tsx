import { withBase } from "@/config/app-base";
import { cx } from "@/lib/cx";

// The name of Yelvo, who makes Plannu, always small beside the words that introduce it. The files are the official ones of the brand
// kit, copied as they are: never redraw or recolor them.

const RATIO = 432.235 / 160.975;
type Props = { width: number; className?: string };

function Picture({ file, width, className }: Props & { file: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local SVG has nothing to optimize
  return <img src={file} alt="Yelvo" width={width} height={Math.round(width / RATIO)} className={cx("shrink-0", className)} />;
}

/** For a background that is always dark. */
export const YelvoNameWhite = (props: Props) => <Picture file={withBase("/brand/yelvo-wordmark-white.svg")} {...props} />;

/** Forest on the light theme, white on the dark one. */
export const YelvoName = ({ width }: { width: number }) => (
  <>
    <Picture file={withBase("/brand/yelvo-wordmark-forest.svg")} width={width} className="dark:hidden" />
    <YelvoNameWhite width={width} className="hidden dark:block" />
  </>
);
