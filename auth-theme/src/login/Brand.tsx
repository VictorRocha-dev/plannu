import { brand } from "@/config/brand";
import { cx } from "@/lib/cx";
import logoUrl from "../../../web/public/brand/plannu-logo.svg";
import symbolUrl from "../../../web/public/brand/plannu-symbol.svg";

// Same drawings and ratios as web/src/components/brand/Logo.tsx. That file points at "/brand/*.svg" in the web app's public folder,
// which does not exist under Keycloak, so the SVGs are imported (bundled into the theme) instead.

type ImageProps = { height: number; className?: string };

function BrandImage({ src, ratio, height, alt, className }: ImageProps & { src: string; ratio: number; alt: string }) {
  return <img src={src} alt={alt} height={height} width={Math.round(height * ratio)} className={cx("shrink-0", className)} />;
}

/** Mascot and name. */
export const Logo = (props: ImageProps) => <BrandImage src={logoUrl} ratio={996 / 322.2} alt={brand.name} {...props} />;

/** Mascot as an illustration, with no name to read out. */
export const Mascot = (props: ImageProps) => <BrandImage src={symbolUrl} ratio={130 / 179} alt="" {...props} />;
