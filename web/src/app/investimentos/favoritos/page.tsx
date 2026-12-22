import type { Metadata } from "next";
import { FavoritesView } from "@/features/investments/favorites/FavoritesView";
import { withApi } from "@/server/api/page";
import { readWatchlist } from "@/server/api/watchlist";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Favoritos" };

export default withApi(async function FavoritesPage() {
  await pageUser();
  return <FavoritesView watchlist={await readWatchlist(true)} />;
});
