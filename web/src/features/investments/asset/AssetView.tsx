"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Block } from "@/components/common/Card";
import { ArrowLeftIcon, FolderIcon, PlusIcon, StarIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { cx } from "@/lib/cx";
import { addFavoriteAction, removeFavoriteAction } from "@/server/api/watchlist-actions";
import type { MarketAsset, Quote } from "@/server/api/market-types";
import type { Holding } from "@/server/api/investments";
import type { WatchFolder } from "@/server/api/watchlist";
import { AssetMark } from "../AssetMark";
import { CLASS_INFO, CLASS_SLUGS } from "../classes";
import { FolderPicker } from "../favorites/FolderPicker";
import { useInvestmentsArea } from "../InvestmentsShell";
import { quoteLine } from "../market-status";
import { PositionResult } from "../PositionResult";
import { PriceChart } from "../PriceChart";
import { changeText, changeTone, formatPrice, offline, quantityText, realName } from "../text";
import { useHiddenValues } from "../useHiddenValues";
import { useMarket } from "../useMarket";

type Favorite = { id: string; folder_ids: string[] };
type Props = { asset: MarketAsset; favorite: Favorite | null; folders: WatchFolder[] };

/** One paper or coin: its price and chart, the person's part of it, the star of the favorites and "Adicionar à carteira". */
export function AssetView({ asset, favorite, folders }: Props) {
  const { portfolio, openAdd } = useInvestmentsArea();
  const [hidden] = useHiddenValues();
  const { data, loading, error, retry } = useMarket<{ quote: Quote | null; stale: boolean }>(`/api/market/quote?class=${asset.class}&symbol=${encodeURIComponent(asset.symbol)}`);
  const quote = data?.quote ?? null;
  const price = quote?.price ?? asset.price;
  const change = quote ? (quote.previous ? quote.price / quote.previous - 1 : null) : asset.change;
  const held = portfolio.holdings.filter((h) => !h.closed && h.class === asset.class && h.symbol === asset.symbol);
  const info = CLASS_INFO[asset.class];

  return (
    <div className="flex flex-col gap-5">
      <Block>
        <Link href={`/investimentos/buscar?tipo=${CLASS_SLUGS[asset.class]}`} className="-mt-1 -ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[14px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink">
          <ArrowLeftIcon aria-hidden="true" className="size-[18px]" />
          {info.title}
        </Link>

        <div className="mt-3 flex items-start gap-4">
          <AssetMark assetClass={asset.class} symbol={asset.symbol} name={asset.name} size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[24px] leading-8 font-semibold tracking-tight text-ink">{asset.symbol}</h2>
            <p className="text-[14.5px] leading-5 text-ink-muted [overflow-wrap:anywhere]">
              {[realName(asset), info.title].filter(Boolean).join(" · ")}
            </p>
            {asset.sector && asset.sector !== "Outros" ? <p className="text-[13.5px] leading-5 text-ink-subtle">Setor: {asset.sector}</p> : null}
          </div>
          <FavoriteButton asset={asset} favorite={favorite} folders={folders} />
        </div>

        <div className="mt-5 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="num min-w-0">
            {loading && price === null ? (
              <span aria-label="Carregando o preço" role="status" className="block h-11 w-44 animate-pulse rounded-lg bg-surface-muted" />
            ) : price !== null ? (
              <>
                <p className="text-[34px] leading-11 font-semibold tracking-tight text-ink">{formatPrice(price)}</p>
                <p className="text-[14.5px] text-ink-muted">
                  {change !== null ? <span className={cx("font-semibold", changeTone(change))}>{changeText(change)}</span> : null} {change !== null ? "hoje · " : ""}
                  {quote ? quoteLine(asset.class, quote, new Date()) : "Preço da lista do mercado"}
                </p>
              </>
            ) : (
              <p className="text-[14.5px] text-ink-muted">
                {error ?? "Sem preço agora."}{" "}
                <button type="button" onClick={retry} className="font-semibold text-accent-text underline underline-offset-4">
                  Tentar de novo
                </button>
              </p>
            )}
          </div>
          <Button variant="primary" size="lg" icon={PlusIcon} className="max-sm:w-full" onClick={() => openAdd({ assetClass: asset.class, asset: { ...asset, price: price ?? null } })}>
            Adicionar à carteira
          </Button>
        </div>
      </Block>

      {held.length ? (
        <Block title="Sua posição" compact className="sm:p-6">
          <ul className="flex flex-col gap-4">
            {held.map((h) => (
              <li key={h.id} className="flex flex-col gap-3">
                <p className="num text-[14.5px] text-ink-muted">
                  <strong className="font-semibold text-ink">{quantityText(h.class, h.quantity, h.symbol)}</strong>
                  {h.account_name ? ` em ${h.account_name}` : ""}
                </p>
                <PositionResult holding={h} hidden={hidden} />
                <Link href={`/investimentos/carteira?abrir=${h.id}`} className="self-start text-[14px] font-semibold text-accent-text underline-offset-4 hover:underline">
                  Ver movimentos e registrar venda ou proventos
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}

      <Block>
        <PriceChart assetClass={asset.class} symbol={asset.symbol} initialRange={held.length ? "1y" : "1m"} average={averageOf(held)} buys={held.flatMap((h) => h.moves.filter((m) => m.kind === "buy"))} />
      </Block>
    </div>
  );
}

/** Average price over every account that holds the asset, weighted by the quantity. */
function averageOf(held: Holding[]): number | null {
  const priced = held.filter((h) => h.average_price !== null && h.quantity > 0);
  const quantity = priced.reduce((sum, h) => sum + h.quantity, 0);
  return quantity > 0 ? priced.reduce((sum, h) => sum + h.average_price! * h.quantity, 0) / quantity : null;
}

/** The star: follows the asset in Favoritos, with or without investing. With folders, it also picks them. */
function FavoriteButton({ asset, favorite, folders }: { asset: MarketAsset; favorite: Favorite | null; folders: WatchFolder[] }) {
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const starred = favorite !== null;

  const blocked = useWriteGuard();
  const toggle = () => {
    if (blocked()) return;
    start(async () => {
      const r = starred ? await removeFavoriteAction(favorite.id).catch(offline) : await addFavoriteAction({ class: asset.class, symbol: asset.symbol, name: asset.name }).catch(offline);
      if (!r.ok) return void notify.error(r.error);
      notify.success(starred ? `${asset.symbol} saiu dos favoritos.` : `${asset.symbol} está nos favoritos.`);
    });
  };

  return (
    <div className="-mt-1 -mr-2 flex shrink-0 items-center">
      {starred && folders.length ? (
        <Button size="sm" variant="ghost" icon={FolderIcon} onClick={() => setPicking(true)} className="max-sm:w-10 max-sm:px-0" aria-label="Escolher pastas">
          <span className="max-sm:hidden">Pastas</span>
        </Button>
      ) : null}
      <button
        type="button"
        aria-pressed={starred}
        aria-label={starred ? "Tirar dos favoritos" : "Adicionar aos favoritos"}
        disabled={pending}
        onClick={toggle}
        className={cx("grid size-11 place-items-center rounded-xl transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60", starred ? "text-highlight" : "text-ink-muted")}
      >
        <StarIcon variant={starred ? "bold" : "linear"} aria-hidden="true" className="size-6" />
      </button>
      {picking && favorite ? <FolderPicker favoriteId={favorite.id} name={asset.symbol} folders={folders} selected={favorite.folder_ids} onClose={() => setPicking(false)} /> : null}
    </div>
  );
}
