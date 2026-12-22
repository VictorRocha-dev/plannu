import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { readPreferences, savePreferences } from "../src/server/api/preferences";
import { savePreferencesAction } from "../src/server/api/preferences-actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("preferences", () => {
  it("reads them with a lowercase order", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ transactionsOrder: "ASC", dailyBalance: true });
    expect(await readPreferences()).toEqual({ transactionsOrder: "asc", dailyBalance: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/preferences");
    mocks.apiFetch.mockResolvedValueOnce({ transactionsOrder: "DESC", dailyBalance: false });
    expect(await readPreferences()).toEqual({ transactionsOrder: "desc", dailyBalance: false });
  });

  it("saves both fields", async () => {
    mocks.apiFetch.mockResolvedValue({ transactionsOrder: "ASC", dailyBalance: true });
    await savePreferences({ transactionsOrder: "asc", dailyBalance: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/preferences", { method: "PUT", json: { transactionsOrder: "ASC", dailyBalance: true } });
  });

  it("the action answers { ok, data: null } and refreshes the pages", async () => {
    mocks.apiFetch.mockResolvedValue({ transactionsOrder: "DESC", dailyBalance: false });
    expect(await savePreferencesAction({ transactionsOrder: "desc", dailyBalance: false })).toEqual({ ok: true, data: null });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("the action shows the API's message", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(400, "Invalid request", "Ordenação inválida.", undefined, { errors: [{ field: "transactionsOrder", message: "Ordenação inválida." }] }));
    expect(await savePreferencesAction({ transactionsOrder: "asc", dailyBalance: false })).toEqual({ ok: false, error: "Ordenação inválida." });
  });
});
