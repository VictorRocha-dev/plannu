import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), listAccounts: vi.fn(), listCards: vi.fn(), listCategories: vi.fn(), listTags: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/server/api-client", () => ({ apiFetch: mocks.apiFetch }));
vi.mock("../src/server/api/accounts", () => ({ listAccounts: mocks.listAccounts, listCards: mocks.listCards }));
vi.mock("../src/server/api/catalog", () => ({ listCategories: mocks.listCategories, listTags: mocks.listTags }));

import { dataStats } from "../src/server/api/stats";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listAccounts.mockResolvedValue([{}, {}]);
  mocks.listCards.mockResolvedValue([{}]);
  mocks.listCategories.mockResolvedValue([{ kind: "expense" }, { kind: "system" }]);
  mocks.listTags.mockResolvedValue([{}]);
});

describe("dataStats", () => {
  it("counts the lançamentos with one light call instead of downloading them", async () => {
    mocks.apiFetch.mockResolvedValue({ count: 1234, firstDate: "2024-02-03" });
    expect(await dataStats()).toEqual({ transactions: 1234, accounts: 2, cards: 1, categories: 1, tags: 1, first: "2024-02-03" });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/transactions/stats");
    expect(mocks.listAccounts).toHaveBeenCalledWith({ includeArchived: true });
    expect(mocks.listCards).toHaveBeenCalledWith({ includeArchived: true });
  });

  it("has no first date without lançamentos", async () => {
    mocks.apiFetch.mockResolvedValue({ count: 0, firstDate: null });
    expect(await dataStats()).toMatchObject({ transactions: 0, first: null });
  });
});
