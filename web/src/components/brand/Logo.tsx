import { brand } from "@/config/brand";
import { cx } from "@/lib/cx";

// Plannu's logo: Yel, the mascot of every Yelvo product, peeking over a monitor, beside the drawn wordmark.
// The files come from scripts/build-brand.mjs and are made for the navy bars.

type LogoFile = { file: string; ratio: number };
const LOGO: LogoFile = { file: "/brand/plannu-logo.svg", ratio: 996 / 322.2 };
const SYMBOL: LogoFile = { file: "/brand/plannu-symbol.svg", ratio: 130 / 179 };

type ImageProps = { height: number; className?: string };

function LogoImage({ file, ratio, height, alt, className }: LogoFile & ImageProps & { alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local SVG has nothing to optimize
  return <img src={file} alt={alt} height={height} width={Math.round(height * ratio)} className={cx("shrink-0", className)} />;
}

/** Mascot and name, the main signature. */
export const Logo = (props: ImageProps) => <LogoImage {...LOGO} alt={brand.name} {...props} />;

/** Mascot alone, where the name does not fit. */
export const LogoSymbol = (props: ImageProps) => <LogoImage {...SYMBOL} alt={brand.name} {...props} />;

/** Mascot as an illustration, with no name to read out. */
export const Mascot = (props: ImageProps) => <LogoImage {...SYMBOL} alt="" {...props} />;
