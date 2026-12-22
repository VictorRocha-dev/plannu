import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SearchInput } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";
import { AssetMark } from "./AssetMark";
import { CLASS_INFO } from "./classes";
import { changeText, changeTone, formatPrice, realName } from "./text";
import { useMarketList } from "./useMarketList";
import { useVisibleQuote } from "./visibleQuotes";

const PLACEHOLDERS: Record<QuotedClass, string> = {
  stock: "Código ou nome, como PETR4 ou Itaú",
  fii: "Código ou nome, como HGLG11",
  etf: "Código ou nome, como BOVA11",
  bdr: "Código ou nome, como AAPL34",
  crypto: "Código ou nome, como BTC ou Solana",
};

const WHAT: Record<QuotedClass, [one: string, many: string]> = {
  stock: ["ação", "ações"],
  fii: ["fundo imobiliário", "fundos imobiliários"],
  etf: ["ETF", "ETFs"],
  bdr: ["BDR", "BDRs"],
  crypto: ["moeda", "moedas"],
};

type Props = {
  assetClass: QuotedClass;
  /** Rows open the asset page. */
  href?: (asset: MarketAsset) => string;
  /** Rows pick the asset. */
  onPick?: (asset: MarketAsset) => void;
  /** Small tag after the name ("Adicionado", "Na carteira"). */
  tag?: (asset: MarketAsset) => ReactNode;
  /** The list scrolls inside a box of this height; without it, with the page. */
  maxHeight?: string;
  /** Takes the focus when it opens. */
  autoFocus?: boolean;
  className?: string;
};

/** The market of one kind, ready to scroll, the most traded first; typing filters it. Pages arrive as the end comes near. */
export function MarketList({ assetClass, href, onPick, tag, maxHeight, autoFocus = false, className }: Props) {
  const [text, setText] = useState("");
  const { assets, total, loading, error, ended, more, retry } = useMarketList(assetClass, text);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const query = text.trim();
  const [one, many] = WHAT[assetClass];

  // The end of the list asks for the next page while there is one.
  useEffect(() => {
    const target = end.current;
    if (!target || ended || error) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && more(), { root: maxHeight ? box.current : null, rootMargin: "320px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, ended, error, maxHeight, assets.length]);

  const first = loading && assets.length === 0;
  const status = error
    ? error
    : first
      ? query
        ? "Buscando…"
        : "Carregando a lista…"
      : total === 0
        ? `Nada encontrado com “${query}”. Confira o código no app da corretora.`
        : query
          ? `${total} ${total === 1 ? "resultado" : "resultados"} para “${query}”`
          : assetClass === "crypto"
            ? `${total} ${many}, as maiores primeiro`
            : `${total} ${total === 1 ? one : many}, os mais negociados primeiro`;

  return (
    <div className={cx("flex min-w-0 flex-col gap-2.5", className)}>
      <SearchInput label={`Buscar ${many} pelo código ou nome`} placeholder={PLACEHOLDERS[assetClass]} value={text} onChange={setText} autoComplete="off" autoFocus={autoFocus} aria-controls={listId} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      <p role="status" className={cx("min-h-5 text-[13.5px] leading-5", error ? "font-medium text-danger" : "text-ink-muted")}>
        {status}
        {error ? (
          <button type="button" onClick={retry} className="ml-2 font-semibold text-accent-text underline underline-offset-4">
            Tentar de novo
          </button>
        ) : null}
      </p>
      <div ref={box} className={cx(maxHeight && "-mx-1 overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]")} style={maxHeight ? { maxHeight } : undefined}>
        <ul id={listId} aria-label={`Lista de ${many}`} aria-busy={loading || undefined} className="divide-y divide-line">
          {assets.map((asset) => (
            <MarketRow key={asset.symbol} asset={asset} href={href?.(asset)} onPick={onPick} tag={tag?.(asset)} />
          ))}
          {loading ? Array.from({ length: first ? 7 : 2 }, (_, i) => <SkeletonRow key={`s${i}`} />) : null}
        </ul>
        <div ref={end} aria-hidden="true" className="h-px" />
      </div>
    </div>
  );
}

function MarketRow({ asset, href, onPick, tag }: { asset: MarketAsset; href?: string; onPick?: (asset: MarketAsset) => void; tag?: ReactNode }) {
  // Coins come without a price: it is fetched while the row is on screen.
  const { ref, quote } = useVisibleQuote(asset.class, asset.symbol, asset.price === null);
  const price = asset.price ?? quote?.price ?? null;
  const change = asset.price !== null ? (Number.isFinite(asset.change) ? asset.change : null) : (quote?.change ?? null);
  const body = (
    <>
      <AssetMark assetClass={asset.class} symbol={asset.symbol} name={asset.name} size={38} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[15px] leading-6 font-semibold text-ink">{asset.symbol}</span>
          {tag}
        </span>
        <span className="block truncate text-[13.5px] leading-5 text-ink-muted">{[realName(asset) ?? CLASS_INFO[asset.class].title, asset.sector && asset.sector !== "Outros" ? asset.sector : null].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="num shrink-0 text-right">
        {price !== null ? (
          <>
            <span className="block text-[14.5px] leading-6 font-medium text-ink">{formatPrice(price)}</span>
            {change !== null ? <span className={cx("block text-[13px] leading-5", changeTone(change))}>{changeText(change)}</span> : <span className="block h-5" />}
          </>
        ) : quote === null ? (
          <span className="text-[13px] text-ink-subtle">Sem preço agora</span>
        ) : (
          <span aria-hidden="true" className="block space-y-1.5">
            <span className="ml-auto block h-3.5 w-16 animate-pulse rounded bg-surface-muted" />
            <span className="ml-auto block h-3 w-10 animate-pulse rounded bg-surface-muted" />
          </span>
        )}
      </span>
    </>
  );
  const classes = "flex min-h-[62px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2";
  return (
    <li ref={ref} className="py-0.5">
      {href ? (
        <Link href={href} className={classes}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={() => onPick?.(asset)} className={classes}>
          {body}
        </button>
      )}
    </li>
  );
}

function SkeletonRow() {
  return (
    <li aria-hidden="true" className="flex min-h-[66px] items-center gap-3 px-2">
      <span className="size-[38px] shrink-0 animate-pulse rounded-full bg-surface-muted" />
      <span className="flex-1 space-y-2">
        <span className="block h-3.5 w-20 animate-pulse rounded bg-surface-muted" />
        <span className="block h-3 w-40 max-w-full animate-pulse rounded bg-surface-muted" />
      </span>
      <span className="w-16 space-y-2">
        <span className="ml-auto block h-3.5 w-16 animate-pulse rounded bg-surface-muted" />
        <span className="ml-auto block h-3 w-10 animate-pulse rounded bg-surface-muted" />
      </span>
    </li>
  );
}
