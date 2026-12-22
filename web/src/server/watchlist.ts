import { isQuoted, isSymbol } from "@/domain/investments";
import { quoteKey, quotesOf, type Stored } from "./market/store";
import type { MarketDataProvider, Quote, QuotedClass } from "./market/types";
import { InputError } from "./mutations";
import type { Q } from "./sql";

// Favorites: papers and coins the person follows, with or without investing, in folders of their own.

export type FavoriteInput = { class: QuotedClass; symbol: string; name: string };

export type Favorite = FavoriteInput & {
  id: number;
  folder_ids: number[];
  quote: Quote | null;
  /** The price is older than it should be. */
  stale: boolean;
};

export type WatchFolder = { id: number; name: string };

export type Watchlist = { folders: WatchFolder[]; favorites: Favorite[] };

/** Newest first. With `refresh` it asks the market for prices that are missing or old. */
export async function readWatchlist(q: Q, provider: MarketDataProvider, refresh: boolean): Promise<Watchlist> {
  const rows = await q.all<FavoriteInput & { id: number }>("SELECT id, class, symbol, name FROM watchlist ORDER BY id DESC");
  const links = await q.all<{ folder_id: number; watch_id: number }>("SELECT folder_id, watch_id FROM watch_folder_items");
  const quotes: Map<string, Stored<Quote>> = await quotesOf(q, provider, rows, refresh);
  return {
    folders: await q.all<WatchFolder>("SELECT id, name FROM watch_folders ORDER BY position, id"),
    favorites: rows.map((r) => {
      const quote = quotes.get(quoteKey(r.class, r.symbol));
      return { ...r, folder_ids: links.filter((l) => l.watch_id === r.id).map((l) => l.folder_id), quote: quote?.data ?? null, stale: quote?.stale ?? false };
    }),
  };
}

const MAX_NAME = 60;

/** Adds a favorite, or gives back the one that already exists. */
export async function addFavorite(q: Q, input: FavoriteInput): Promise<number> {
  if (!isQuoted(input.class) || !isSymbol(input.symbol)) throw new InputError("Escolha um investimento da busca.");
  const name = input.name.trim().slice(0, MAX_NAME) || input.symbol;
  const found = await q.get<{ id: number }>("SELECT id FROM watchlist WHERE class = ? AND symbol = ?", [input.class, input.symbol]);
  if (found) return found.id;
  return (await q.run("INSERT INTO watchlist (class, symbol, name) VALUES (?, ?, ?)", [input.class, input.symbol, name])).lastInsertRowid;
}

export async function removeFavorite(q: Q, id: number) {
  await q.run("DELETE FROM watch_folder_items WHERE watch_id = ?", [id]);
  await q.run("DELETE FROM watchlist WHERE id = ?", [id]);
}

export async function saveFolder(q: Q, name: string, id?: number): Promise<number> {
  const clean = name.trim().slice(0, MAX_NAME);
  if (!clean) throw new InputError("Dê um nome à pasta.");
  const clash = await q.get<{ id: number }>("SELECT id FROM watch_folders WHERE name = ? COLLATE NOCASE", [clean]);
  if (clash && clash.id !== id) throw new InputError("Já existe uma pasta com esse nome.");
  if (id) {
    if ((await q.run("UPDATE watch_folders SET name = ? WHERE id = ?", [clean, id])).changes === 0) throw new InputError("Pasta não encontrada.");
    return id;
  }
  return (await q.run("INSERT INTO watch_folders (name, position) VALUES (?, (SELECT coalesce(max(position), 0) + 1 FROM watch_folders))", [clean])).lastInsertRowid;
}

/** The favorites stay; only the folder goes. */
export async function deleteFolder(q: Q, id: number) {
  await q.run("DELETE FROM watch_folder_items WHERE folder_id = ?", [id]);
  await q.run("DELETE FROM watch_folders WHERE id = ?", [id]);
}

/** Replaces the folders of a favorite. */
export async function setFolders(q: Q, id: number, folderIds: number[]) {
  if (!(await q.get("SELECT 1 FROM watchlist WHERE id = ?", [id]))) throw new InputError("Favorito não encontrado.");
  const unique = [...new Set(folderIds)];
  for (const folder of unique) if (!(await q.get("SELECT 1 FROM watch_folders WHERE id = ?", [folder]))) throw new InputError("Pasta não encontrada.");
  await q.run("DELETE FROM watch_folder_items WHERE watch_id = ?", [id]);
  for (const folder of unique) await q.run("INSERT INTO watch_folder_items (folder_id, watch_id) VALUES (?, ?)", [folder, id]);
}
