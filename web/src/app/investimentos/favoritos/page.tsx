import type { Metadata } from "next";
import { FavoritesView } from "@/features/investments/favorites/FavoritesView";
import { getQ } from "@/server/db";
import { provider } from "@/server/market/provider";
import { readWatchlist } from "@/server/watchlist";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Favoritos" };

export default async function FavoritesPage() {
  await pageUser();
  return <FavoritesView watchlist={await readWatchlist(await getQ(), provider, true)} />;
}
