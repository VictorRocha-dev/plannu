import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { saveAccounts, saveCards, saveCategories, saveTags } from "../src/server/api/onboarding";
import { saveGuideAccountsAction, saveGuideTagsAction } from "../src/server/api/onboarding-actions";
import { readOnboarding, saveOnboarding } from "../src/server/api/preferences";
import { saveOnboardingAction } from "../src/server/api/preferences-actions";

const calls = () => mocks.apiFetch.mock.calls.map(([path, init]) => `${init?.method ?? "GET"} ${path}`);
const account = { name: "Nubank", institution: "nubank" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("the state of the guide", () => {
  it("reads it in lower case and saves it in upper case", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ status: "DISMISSED" });
    expect(await readOnboarding()).toBe("dismissed");
    expect(mocks.apiFetch).toHaveBeenCalledWith("/preferences/onboarding");
    mocks.apiFetch.mockResolvedValueOnce({ status: "DONE" });
    await saveOnboarding("done");
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/preferences/onboarding", { method: "PUT", json: { status: "DONE" } });
  });

  it("the action refreshes the pages and shows the API's message", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ status: "DONE" });
    expect(await saveOnboardingAction("done")).toEqual({ ok: true, data: null });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(400, "Invalid request", "Estado inválido."));
    expect(await saveOnboardingAction("done")).toEqual({ ok: false, error: "Estado inválido." });
  });
});

describe("saving the items of a step", () => {
  it("creates, updates and removes, each by its own call", async () => {
    mocks.apiFetch.mockImplementation(async (path: string, init?: { method?: string }) => (init?.method === "DELETE" ? undefined : { id: path === "/accounts" ? "new-id" : "old-id" }));
    const results = await saveAccounts([
      { key: "a", id: null, input: account },
      { key: "b", id: "old-id", input: account },
      { key: "c", id: "gone", remove: true, input: account },
      { key: "d", id: null, remove: true, input: account },
    ]);
    expect(results).toEqual([{ key: "a", id: "new-id" }, { key: "b", id: "old-id" }, { key: "c", removed: true }, { key: "d", removed: true }]);
    expect(calls().sort()).toEqual(["DELETE /accounts/gone", "POST /accounts", "PUT /accounts/old-id"]);
  });

  it("one refusal never hides the others, and says why", async () => {
    mocks.apiFetch.mockImplementation(async (_path: string, init: { json: { name: string } }) => {
      if (init.json.name === "Repetida") throw new ApiError(400, "Invalid request", "x", undefined, { errors: [{ field: "name", message: "Já existe uma conta com esse nome." }] });
      if (init.json.name === "Quebra") throw new ApiError(500, "Server error");
      return { id: "ok" };
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const results = await saveAccounts([
      { key: "a", id: null, input: { name: "Boa" } },
      { key: "b", id: null, input: { name: "Repetida" } },
      { key: "c", id: null, input: { name: "Quebra" } },
    ]);
    expect(results).toEqual([{ key: "a", id: "ok" }, { key: "b", error: "Já existe uma conta com esse nome." }, { key: "c", error: "Não foi possível salvar. Tente de novo." }]);
  });

  it("a removed card is archived", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await saveCards([{ key: "a", id: "card-1", remove: true, input: { name: "x", limit_cents: 0, closing_day: 1, due_day: 2 } }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/cards/card-1", { method: "PATCH", json: { archived: true } });
  });

  it("a category that already has lançamentos is not removed", async () => {
    mocks.apiFetch.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path.startsWith("/categories?") || path === "/categories") return [{ id: "used", usage: 3 }, { id: "free", usage: 0 }];
      return init?.method === "DELETE" ? undefined : { id: "x" };
    });
    const input = { name: "x", kind: "expense" as const, color: "ef4444", icon: "star" };
    const results = await saveCategories([
      { key: "a", id: "used", remove: true, input },
      { key: "b", id: "free", remove: true, input },
    ]);
    expect(results[0].error).toMatch(/já tem lançamentos/);
    expect(results[1]).toEqual({ key: "b", removed: true });
    expect(calls()).toContain("DELETE /categories/free");
    expect(calls()).not.toContain("DELETE /categories/used");
  });

  it("tags are created, renamed and removed", async () => {
    mocks.apiFetch.mockImplementation(async (_p: string, init?: { method?: string }) => (init?.method === "DELETE" ? undefined : { id: "t" }));
    const results = await saveTags([
      { key: "a", id: null, input: { name: "Viagem" } },
      { key: "b", id: "t2", remove: true, input: { name: "Casa" } },
    ]);
    expect(results).toEqual([{ key: "a", id: "t" }, { key: "b", removed: true }]);
  });
});

describe("the actions of a step", () => {
  it("the first thing saved takes the guide out of 'never started'", async () => {
    mocks.apiFetch.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === "/preferences/onboarding") return init?.method === "PUT" ? { status: "DISMISSED" } : { status: "PENDING" };
      return { id: "new" };
    });
    const r = await saveGuideAccountsAction([{ key: "a", id: null, input: account }]);
    expect(r).toEqual({ ok: true, data: [{ key: "a", id: "new" }] });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/preferences/onboarding", { method: "PUT", json: { status: "DISMISSED" } });
  });

  it("does not touch the state when nothing was saved or it is already past pending", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(400, "Invalid request", "Informe o nome."));
    await saveGuideTagsAction([{ key: "a", id: null, input: { name: "" } }]);
    expect(calls().some((c) => c.includes("/preferences/onboarding"))).toBe(false);

    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({});
    mocks.apiFetch.mockImplementation(async (path: string) => (path === "/preferences/onboarding" ? { status: "DONE" } : { id: "t" }));
    await saveGuideTagsAction([{ key: "a", id: null, input: { name: "Viagem" } }]);
    expect(calls().filter((c) => c.startsWith("PUT /preferences"))).toEqual([]);
  });
});
