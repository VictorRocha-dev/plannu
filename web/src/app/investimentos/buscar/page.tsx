import type { Metadata } from "next";
import { classFromSlug } from "@/features/investments/classes";
import { SearchView } from "@/features/investments/search/SearchView";
import { getQ } from "@/server/db";
import { provider } from "@/server/market/provider";
import { readWatchlist } from "@/server/watchlist";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Buscar investimentos" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ tipo?: string | string[] }> }) {
  await pageUser();
  const { tipo } = await searchParams;
  const watchlist = await readWatchlist(await getQ(), provider, false);
  return <SearchView initialClass={(typeof tipo === "string" && classFromSlug(tipo)) || "stock"} favorites={watchlist.favorites.map((f) => `${f.class}:${f.symbol}`)} />;
}
