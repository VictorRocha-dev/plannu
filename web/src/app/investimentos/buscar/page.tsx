import type { Metadata } from "next";
import { classFromSlug } from "@/features/investments/classes";
import { SearchView } from "@/features/investments/search/SearchView";
import { withApi } from "@/server/api/page";
import { readWatchlist } from "@/server/api/watchlist";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Buscar investimentos" };

export default withApi(async function SearchPage({ searchParams }: { searchParams: Promise<{ tipo?: string | string[] }> }) {
  await pageUser();
  const [{ tipo }, watchlist] = await Promise.all([searchParams, readWatchlist(false)]);
  return <SearchView initialClass={(typeof tipo === "string" && classFromSlug(tipo)) || "stock"} favorites={watchlist.favorites.map((f) => `${f.class}:${f.symbol}`)} />;
});
