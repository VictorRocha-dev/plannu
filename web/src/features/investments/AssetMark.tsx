import { withBase } from "@/config/app-base";
import { useState } from "react";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { isQuoted, type AssetClass } from "@/domain/investments";
import { cx } from "@/lib/cx";
import { CLASS_INFO } from "./classes";

type Props = {
  assetClass: AssetClass;
  symbol: string | null;
  name: string;
  /** Bank of the account, for the classes with no logo of their own. */
  institution?: string | null;
  color?: string | null;
  size?: number;
  className?: string;
};

/** Logo of a paper or coin, fetched through the app; its first letters when there is none. Fixed income and funds take the bank's mark. */
export function AssetMark({ assetClass, symbol, name, institution = null, color = null, size = 40, className }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = cx("relative grid shrink-0 place-items-center overflow-hidden rounded-full", className);
  if (!isQuoted(assetClass) || !symbol) {
    if (institution) return <InstitutionMark institution={institution} color={color} name={name} size={size} className={className} />;
    const Glyph = CLASS_INFO[assetClass].icon;
    return (
      <span aria-hidden="true" className={box} style={{ width: size, height: size, background: `#${CLASS_INFO[assetClass].color}`, color: "#ffffff" }}>
        <Glyph size={2 * Math.round(size * 0.26)} />
      </span>
    );
  }
  // Coins go by their whole code (up to 4 letters, as SHIB), papers by the first two; the longer, the smaller.
  const initials = symbol.slice(0, assetClass === "crypto" ? 4 : 2);
  const letters = (
    <span aria-hidden="true" className={cx(box, "bg-accent-soft font-semibold tracking-tight text-accent-text")} style={{ width: size, height: size, fontSize: Math.max(8, size * (initials.length > 3 ? 0.24 : initials.length > 2 ? 0.28 : 0.32)) }}>
      {initials}
    </span>
  );
  if (failed === symbol) return letters;
  const src = withBase(`/api/market/logo/${encodeURIComponent(symbol)}${assetClass === "crypto" ? "?crypto" : ""}`);
  return (
    <span aria-hidden="true" className={cx(box, "bg-white after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-ink/10 after:ring-inset")} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small logo served by the app, no resizing needed */}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full object-contain"
        onError={() => setFailed(symbol)}
        // A logo that failed before the page became interactive fires no event.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) setFailed(symbol);
        }}
      />
    </span>
  );
}
