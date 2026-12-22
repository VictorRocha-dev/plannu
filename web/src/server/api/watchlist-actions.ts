"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { addFavorite, deleteFolder, removeFavorite, saveFolder, setFolders, type FavoriteInput } from "./watchlist";

// Server actions of Favoritos over the Spring API. Same names and answers as the ones in actions.ts, with string ids.

export async function addFavoriteAction(input: FavoriteInput): Promise<ActionResult<string>> {
  return apiWrite(() => addFavorite(input));
}
export async function removeFavoriteAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => removeFavorite(id));
}
export async function saveWatchFolderAction(name: string, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveFolder(name, id));
}
export async function deleteWatchFolderAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteFolder(id));
}
export async function setFavoriteFoldersAction(id: string, folderIds: string[]): Promise<ActionResult<void>> {
  return apiWrite(() => setFolders(id, folderIds));
}
