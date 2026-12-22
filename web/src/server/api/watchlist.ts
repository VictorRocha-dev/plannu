import "server-only";
import { apiFetch } from "../api-client";
import { lower, upper } from "./investment-wire";
import type { Quote, QuotedClass } from "./market-types";
import { query, segment } from "./http";
import type { Schemas } from "./types";

// Favorites over the Spring API: papers and coins the person follows, with or without investing, in folders of their own.

export type FavoriteInput = { class: QuotedClass; symbol: string; name: string };

export type Favorite = FavoriteInput & {
  id: string;
  folder_ids: string[];
  quote: Quote | null;
  /** The price is older than it should be. */
  stale: boolean;
};

export type WatchFolder = { id: string; name: string };

export type Watchlist = { folders: WatchFolder[]; favorites: Favorite[] };

/** What the API sends (WatchlistResponse). */
type WatchlistPayload = {
  folders: WatchFolder[];
  favorites: { id: string; assetClass: Uppercase<QuotedClass>; symbol: string; name: string; folderIds: string[]; quote: Quote | null; stale: boolean }[];
};

/** Newest first. With `refresh` it asks the market for prices that are missing or old. */
export async function readWatchlist(refresh: boolean): Promise<Watchlist> {
  const payload = await apiFetch<WatchlistPayload>(`/watchlist${query({ refresh: refresh ? true : undefined })}`);
  return {
    folders: payload.folders.map((f) => ({ id: f.id, name: f.name })),
    favorites: payload.favorites.map((f) => ({ id: f.id, class: lower(f.assetClass), symbol: f.symbol, name: f.name, folder_ids: f.folderIds, quote: f.quote, stale: f.stale })),
  };
}

/** Adds a favorite, or gives back the id of the one that already exists. */
export async function addFavorite(input: FavoriteInput): Promise<string> {
  const body = { assetClass: upper(input.class), symbol: input.symbol, name: input.name.trim() } satisfies Partial<Schemas["FavoriteRequest"]>;
  const created = await apiFetch<Schemas["CreatedResponse"]>("/watchlist", { method: "POST", json: body });
  return created.id;
}

export async function removeFavorite(id: string): Promise<void> {
  await apiFetch(`/watchlist/${segment(id)}`, { method: "DELETE" });
}

/** Creates a folder, or renames the one with `id`. Returns its id. */
export async function saveFolder(name: string, id?: string): Promise<string> {
  const body = { name: name.trim() } satisfies Partial<Schemas["FolderRequest"]>;
  if (id === undefined) return (await apiFetch<Schemas["CreatedResponse"]>("/watchlist/folders", { method: "POST", json: body })).id;
  await apiFetch(`/watchlist/folders/${segment(id)}`, { method: "PATCH", json: body });
  return id;
}

/** The favorites stay; only the folder goes. */
export async function deleteFolder(id: string): Promise<void> {
  await apiFetch(`/watchlist/folders/${segment(id)}`, { method: "DELETE" });
}

/** Replaces the folders of a favorite. */
export async function setFolders(id: string, folderIds: string[]): Promise<void> {
  await apiFetch(`/watchlist/${segment(id)}/folders`, { method: "PUT", json: { folderIds: [...new Set(folderIds)] } satisfies Partial<Schemas["FolderIdsRequest"]> });
}
