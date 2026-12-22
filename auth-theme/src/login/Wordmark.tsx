import logoSvg from "../../../web/public/brand/plannu-logo.svg?raw";
import { brand } from "@/config/brand";
import { cx } from "@/lib/cx";

// The drawn name from web/public/brand/plannu-logo.svg, without the mascot (Yel is drawn beside it) and in the text color,
// so it reads on the light and on the dark card. Taken from the same file, so a new logo needs no change here.
const WORDMARK = (logoSvg.match(/<g transform="translate\(276 0\)">[\s\S]*?<\/g>/)?.[0] ?? "").replace(/#FFFFFF/gi, "currentColor");

export function Wordmark({ height = 30, className }: { height?: number; className?: string }) {
  return (
    <svg
      viewBox="272 -50 730 212"
      role="img"
      aria-label={brand.name}
      height={height}
      width={Math.round((height * 730) / 212)}
      className={cx("shrink-0 text-ink", className)}
      dangerouslySetInnerHTML={{ __html: WORDMARK }}
    />
  );
}
