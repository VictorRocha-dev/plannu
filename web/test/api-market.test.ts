import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      readonly status: number,
      readonly title: string,
      readonly detail?: string,
      readonly type?: string,
      readonly extensions: Record<string, unknown> = {},
    ) {
      super(detail ?? title);
    }
  }
  return { apiFetch: vi.fn(), ApiError };
});
vi.mock("../src/server/api-client", () => ({ apiFetch: mocks.apiFetch, ApiError: mocks.ApiError }));

import { browseAssets, findB3Asset, historyOf, readQuote, searchAssets } from "../src/server/api/market";
import { HISTORY_RANGES, isIntraday } from "../src/server/api/market-types";

const petr = { symbol: "PETR4", name: "Petrobras PN", assetClass: "STOCK", price: 38.2, change: -0.006, sector: "Petróleo" };
const mapped = { symbol: "PETR4", name: "Petrobras PN", class: "stock", price: 38.2, change: -0.006, sector: "Petróleo" };
const down = () => new mocks.ApiError(503, "Service Unavailable", "A busca está fora do ar agora. Tente de novo em instantes.");

beforeEach(() => vi.clearAllMocks());

describe("searchAssets", () => {
  it("asks by class and text and maps the papers", async () => {
    mocks.apiFetch.mockResolvedValue({ assets: [petr, { symbol: "BTC", name: "Bitcoin", assetClass: "CRYPTO", price: null, change: null, sector: null }] });
    expect(await searchAssets("stock", "petr")).toEqual([mapped, { symbol: "BTC", name: "Bitcoin", class: "crypto", price: null, change: null, sector: null }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/market/search?class=STOCK&q=petr");
  });

  it("is null when the provider does not answer, and fails on any other error", async () => {
    mocks.apiFetch.mockRejectedValue(down());
    expect(await searchAssets("fii", "hglg")).toBeNull();
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(400, "Dados inválidos", "Tipo inválido."));
    await expect(searchAssets("fii", "hglg")).rejects.toMatchObject({ status: 400, message: "Tipo inválido." });
  });
});

describe("browseAssets", () => {
  it("asks for a page and keeps the total", async () => {
    mocks.apiFetch.mockResolvedValue({ assets: [petr], total: 312 });
    expect(await browseAssets("stock", "", 40, 40)).toEqual({ assets: [mapped], total: 312 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/market/list?class=STOCK&q=&offset=40&limit=40");
  });

  it("is null when the list is down", async () => {
    mocks.apiFetch.mockRejectedValue(down());
    expect(await browseAssets("etf", "ivv", 0, 40)).toBeNull();
  });
});

describe("historyOf", () => {
  it("answers the prices and dividends as they come", async () => {
    const history = { points: [{ date: "2026-12-01", price: 37.1 }], dividends: [{ date: "2026-11-20", amount: 0.4 }] };
    mocks.apiFetch.mockResolvedValue(history);
    expect(await historyOf({ class: "fii", symbol: "HGLG11" }, "6m")).toEqual(history);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/market/history?class=FII&symbol=HGLG11&range=6m");
  });

  it("is null when the history is down", async () => {
    mocks.apiFetch.mockRejectedValue(down());
    expect(await historyOf({ class: "crypto", symbol: "BTC" }, "1d")).toBeNull();
  });
});

describe("readQuote", () => {
  it("answers the quote and, with a date, the close of that day", async () => {
    const answer = { quote: { price: 38.2, previous: 37.9, at: "2026-12-18T20:00:00Z" }, stale: false, close: { date: "2026-03-02", price: 36.5 } };
    mocks.apiFetch.mockResolvedValue(answer);
    expect(await readQuote({ class: "stock", symbol: "PETR4" }, "2026-03-02")).toEqual(answer);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/market/quote?class=STOCK&symbol=PETR4&date=2026-03-02");
  });

  it("leaves the date out when there is none", async () => {
    mocks.apiFetch.mockResolvedValue({ quote: null, stale: false, close: null });
    await readQuote({ class: "crypto", symbol: "ETH" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/market/quote?class=CRYPTO&symbol=ETH");
  });

  it("is null when the price is down", async () => {
    mocks.apiFetch.mockRejectedValue(down());
    expect(await readQuote({ class: "stock", symbol: "PETR4" })).toBeNull();
  });
});

describe("findB3Asset", () => {
  it("finds the paper in its own class with one call", async () => {
    mocks.apiFetch.mockResolvedValue({ assets: [{ ...petr, symbol: "PETR3" }, petr] });
    expect(await findB3Asset("PETR4", "stock")).toEqual(mapped);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });

  it("looks in the other classes when the address has the wrong one", async () => {
    mocks.apiFetch.mockImplementation(async (path: string) => ({ assets: path.includes("class=FII") ? [{ ...petr, symbol: "HGLG11", assetClass: "FII" }] : [] }));
    expect((await findB3Asset("HGLG11", "stock"))?.class).toBe("fii");
    expect(mocks.apiFetch).toHaveBeenCalledTimes(4);
  });

  it("is undefined when no list has it, or the lists are down", async () => {
    mocks.apiFetch.mockResolvedValue({ assets: [] });
    expect(await findB3Asset("XXXX3", "stock")).toBeUndefined();
    mocks.apiFetch.mockRejectedValue(down());
    expect(await findB3Asset("XXXX3", "stock")).toBeUndefined();
  });
});

describe("market types", () => {
  it("keeps the ranges of the screens", () => {
    expect(HISTORY_RANGES).toEqual(["1d", "1w", "1m", "3m", "6m", "1y", "5y", "max"]);
    expect(isIntraday("1w")).toBe(true);
    expect(isIntraday("1m")).toBe(false);
  });
});
