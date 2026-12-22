import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { archiveCategory, categoryUsage, deleteCategory, deleteTag, listCategories, listTags, saveCategory, saveTag } from "../src/server/api/catalog";
import { archiveCategoryAction, deleteCategoryAction, deleteTagAction, saveCategoryAction, saveTagAction } from "../src/server/api/catalog-actions";

const FOOD = "11111111-1111-4111-8111-111111111111";
const MARKET = "22222222-2222-4222-8222-222222222222";
const SYSTEM = "33333333-3333-4333-8333-333333333333";

const food = { id: FOOD, name: "Alimentação", kind: "EXPENSE", color: "ef4444", icon: "utensils", parentId: null, archived: false, systemKey: null, usage: 12 };
const market = { id: MARKET, name: "Mercado", kind: "EXPENSE", color: "f97316", icon: "cart", parentId: FOOD, archived: true, systemKey: null, usage: 0 };
const system = { id: SYSTEM, name: "Ajuste de saldo", kind: "SYSTEM", color: "64748b", icon: "scale", parentId: null, archived: false, systemKey: "balance_adjustment", usage: 3 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("categories", () => {
  it("lists categories with lowercase kinds and 0/1 flags", async () => {
    mocks.apiFetch.mockResolvedValue([food, market, system]);
    expect(await listCategories()).toEqual([
      { id: FOOD, name: "Alimentação", kind: "expense", color: "ef4444", icon: "utensils", parent_id: null, archived: 0, system_key: null },
      { id: MARKET, name: "Mercado", kind: "expense", color: "f97316", icon: "cart", parent_id: FOOD, archived: 1, system_key: null },
      { id: SYSTEM, name: "Ajuste de saldo", kind: "system", color: "64748b", icon: "scale", parent_id: null, archived: 0, system_key: "balance_adjustment" },
    ]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/categories");
  });

  it("asks for archived ones only when told to", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    await listCategories({ includeArchived: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/categories?includeArchived=true");
  });

  it("counts the usage of the categories that have lançamentos, archived ones included", async () => {
    mocks.apiFetch.mockResolvedValue([food, market, system]);
    expect(await categoryUsage()).toEqual({ [FOOD]: 12, [SYSTEM]: 3 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/categories?includeArchived=true");
  });

  it("creates a category with its kind, and replaces one by id", async () => {
    mocks.apiFetch.mockResolvedValue(food);
    expect(await saveCategory({ name: " Alimentação ", kind: "income", color: "#EF4444", icon: "utensils" })).toBe(FOOD);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/categories", { method: "POST", json: { name: "Alimentação", kind: "INCOME", color: "#EF4444", icon: "utensils", parentId: null } });
    expect(await saveCategory({ name: "Mercado", kind: "expense", color: "f97316", icon: "cart", parent_id: FOOD }, MARKET)).toBe(FOOD);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/categories/${MARKET}`, { method: "PUT", json: { name: "Mercado", kind: "EXPENSE", color: "f97316", icon: "cart", parentId: FOOD } });
  });

  it("deletes with or without a destination for its lançamentos", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await deleteCategory(FOOD);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/categories/${FOOD}`, { method: "DELETE" });
    await deleteCategory(FOOD, null);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/categories/${FOOD}`, { method: "DELETE" });
    await deleteCategory(FOOD, MARKET);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/categories/${FOOD}?moveTo=${MARKET}`, { method: "DELETE" });
  });

  it("archives and restores", async () => {
    mocks.apiFetch.mockResolvedValue(food);
    await archiveCategory(FOOD, true);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/categories/${FOOD}`, { method: "PATCH", json: { archived: true } });
  });
});

describe("tags", () => {
  it("lists tags with their usage", async () => {
    mocks.apiFetch.mockResolvedValue([{ id: FOOD, name: "viagem", usage: 4 }]);
    expect(await listTags()).toEqual([{ id: FOOD, name: "viagem", usage: 4 }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/tags");
  });

  it("creates, renames and deletes", async () => {
    mocks.apiFetch.mockResolvedValue({ id: FOOD, name: "viagem", usage: 0 });
    expect(await saveTag("  viagem ")).toBe(FOOD);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/tags", { method: "POST", json: { name: "viagem" } });
    expect(await saveTag("férias", MARKET)).toBe(FOOD);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/tags/${MARKET}`, { method: "PUT", json: { name: "férias" } });
    await deleteTag(MARKET);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/tags/${MARKET}`, { method: "DELETE" });
  });
});

describe("category and tag actions", () => {
  it("answer { ok, data } and refresh the pages", async () => {
    mocks.apiFetch.mockResolvedValue(food);
    expect(await saveCategoryAction({ name: "Alimentação", kind: "expense", color: "ef4444", icon: "utensils" })).toEqual({ ok: true, data: FOOD });
    expect(await archiveCategoryAction(FOOD, true)).toEqual({ ok: true, data: undefined });
    expect(await deleteCategoryAction(FOOD, null)).toEqual({ ok: true, data: undefined });
    expect(await saveTagAction("viagem")).toEqual({ ok: true, data: FOOD });
    expect(await deleteTagAction(FOOD)).toEqual({ ok: true, data: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(5);
  });

  it("show the API's Portuguese message", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(409, "Conflict", "Já existe uma tag com esse nome."));
    expect(await saveTagAction("viagem")).toEqual({ ok: false, error: "Já existe uma tag com esse nome." });
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid request", "Escolha outra categoria para receber os lançamentos.", undefined, { errors: [{ field: "moveTo", message: "Escolha outra categoria para receber os lançamentos." }] }));
    expect(await deleteCategoryAction(FOOD, FOOD)).toEqual({ ok: false, error: "Escolha outra categoria para receber os lançamentos." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
