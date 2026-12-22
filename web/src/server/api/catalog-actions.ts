"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { archiveCategory, deleteCategory, deleteTag, saveCategory, saveTag, type CategoryInput } from "./catalog";

// Server actions of Categorias and Tags over the Spring API. Same names and answers as the ones in actions.ts, with string ids.

export async function saveCategoryAction(input: CategoryInput, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveCategory(input, id));
}
export async function deleteCategoryAction(id: string, moveTo: string | null): Promise<ActionResult<void>> {
  return apiWrite(() => deleteCategory(id, moveTo));
}
export async function archiveCategoryAction(id: string, archived: boolean): Promise<ActionResult<void>> {
  return apiWrite(() => archiveCategory(id, archived));
}
export async function saveTagAction(name: string, id?: string): Promise<ActionResult<string>> {
  return apiWrite(() => saveTag(name, id));
}
export async function deleteTagAction(id: string): Promise<ActionResult<void>> {
  return apiWrite(() => deleteTag(id));
}
