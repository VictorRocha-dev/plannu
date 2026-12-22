import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LISTED_COINS } from "@/config/crypto";
import { isSymbol } from "@/domain/investments";
import { AssetView } from "@/features/investments/asset/AssetView";
import { classFromSlug } from "@/features/investments/classes";
import { getQ } from "@/server/db";
import { provider } from "@/server/market/provider";
import { b3List, storedB3 } from "@/server/market/store";
import type { MarketAsset } from "@/server/market/types";
import { readWatchlist } from "@/server/watchlist";
import { pageUser } from "@/server/session";

type Params = { params: Promise<{ classe: string; codigo: string }> };

async function read({ params }: Params) {
  const { classe, codigo } = await params;
  const assetClass = classFromSlug(classe);
  const symbol = decodeURIComponent(codigo).toUpperCase();
  if (!assetClass || !isSymbol(symbol)) notFound();
  return { assetClass, symbol };
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  return { title: (await read(props)).symbol };
}

/** One paper or coin, held or not: its price over time, the person's part of it and the way to add it. */
export default async function AssetPage(props: Params) {
  await pageUser();
  const { assetClass, symbol } = await read(props);
  const q = await getQ();
  const watchlist = await readWatchlist(q, provider, false);
  let asset: MarketAsset | undefined;
  if (assetClass === "crypto") {
    const coin = LISTED_COINS.find((c) => c.symbol === symbol);
    const name = coin?.name ?? watchlist.favorites.find((f) => f.class === "crypto" && f.symbol === symbol)?.name ?? symbol;
    asset = { symbol, name, class: "crypto", price: null, change: null, sector: null };
  } else {
    // The stored list is enough most of the time; the first visit of the day may have to fetch it.
    asset = (await storedB3(q)).get(symbol) ?? (await b3List(q, provider))?.find((a) => a.symbol === symbol);
    if (asset && asset.class !== assetClass) notFound();
    asset ??= { symbol, name: symbol, class: assetClass, price: null, change: null, sector: null };
  }
  const favorite = watchlist.favorites.find((f) => f.class === assetClass && f.symbol === symbol) ?? null;
  return <AssetView asset={asset} favorite={favorite ? { id: favorite.id, folder_ids: favorite.folder_ids } : null} folders={watchlist.folders} />;
}
