import "server-only";
import type { Category, Tag } from "@/domain/types";
import { apiFetch } from "../api-client";
import { flag, query, segment } from "./http";
import type { Schemas, WithApiIds } from "./types";

// Categories and tags from the Spring API, in the shape the screens already use.

type CategoryPayload = Schemas["CategoryResponse"];
type TagPayload = Schemas["TagResponse"];

const toCategory = (c: CategoryPayload): WithApiIds<Category> => ({
  id: c.id,
  name: c.name,
  kind: c.kind.toLowerCase() as Category["kind"],
  color: c.color,
  icon: c.icon,
  parent_id: c.parentId,
  archived: flag(c.archived),
  system_key: c.systemKey,
});

const toTag = (t: TagPayload): WithApiIds<Tag> => ({ id: t.id, name: t.name, usage: t.usage });

const categories = (includeArchived: boolean) => apiFetch<CategoryPayload[]>(`/categories${query({ includeArchived: includeArchived ? true : undefined })}`);

export async function listCategories(options: { includeArchived?: boolean } = {}): Promise<WithApiIds<Category>[]> {
  return (await categories(options.includeArchived === true)).map(toCategory);
}

export async function listTags(): Promise<WithApiIds<Tag>[]> {
  return (await apiFetch<TagPayload[]>("/tags")).map(toTag);
}

/** How many lançamentos use each category (to warn before deleting); categories nobody uses are left out. */
export async function categoryUsage(): Promise<Record<string, number>> {
  const rows = await categories(true);
  return Object.fromEntries(rows.filter((c) => c.usage > 0).map((c) => [c.id, c.usage]));
}

export type CategoryInput = { name: string; kind: "expense" | "income"; color: string; icon: string; parent_id?: string | null };

/** Creates the category, or replaces it when `id` is given (the kind never changes). Returns the id. */
export async function saveCategory(input: CategoryInput, id?: string): Promise<string> {
  const body = {
    name: input.name.trim(),
    kind: input.kind.toUpperCase() as Schemas["CategoryRequest"]["kind"],
    color: input.color,
    icon: input.icon,
    parentId: input.parent_id ?? null,
  } satisfies Partial<Schemas["CategoryRequest"]>;
  const saved = await apiFetch<CategoryPayload>(id === undefined ? "/categories" : `/categories/${segment(id)}`, { method: id === undefined ? "POST" : "PUT", json: body });
  return saved.id;
}

/** Removes a category: its lançamentos move to `moveTo`, or lose the category. */
export async function deleteCategory(id: string, moveTo: string | null = null): Promise<void> {
  await apiFetch(`/categories/${segment(id)}${query({ moveTo: moveTo ?? undefined })}`, { method: "DELETE" });
}

export async function archiveCategory(id: string, archived: boolean): Promise<void> {
  await apiFetch(`/categories/${segment(id)}`, { method: "PATCH", json: { archived } satisfies Partial<Schemas["ArchiveRequest"]> });
}

/** Creates the tag, or renames it when `id` is given. Returns the id. */
export async function saveTag(name: string, id?: string): Promise<string> {
  const saved = await apiFetch<TagPayload>(id === undefined ? "/tags" : `/tags/${segment(id)}`, { method: id === undefined ? "POST" : "PUT", json: { name: name.trim() } satisfies Partial<Schemas["TagRequest"]> });
  return saved.id;
}

export async function deleteTag(id: string): Promise<void> {
  await apiFetch(`/tags/${segment(id)}`, { method: "DELETE" });
}
