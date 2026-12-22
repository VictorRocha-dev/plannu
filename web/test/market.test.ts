import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseB3Page, parseCryptoSearch, parseHistory, parseQuote, parseRates } from "@/server/market/parse";
import { LISTED_COINS } from "@/config/crypto";
import { browseAssets, closeOn, historyOf, quoteKey, quoteOf, quotesOf, readRates, refreshRates, searchAssets, storedB3 } from "@/server/market/store";
import type { History, MarketAsset, MarketDataProvider, Quote } from "@/server/market/types";
import { createDb, migrate, sql, type Q } from "@/server/sql";

const seconds = (iso: string) => Date.parse(iso) / 1000;

describe("parseB3Page", () => {
  const row = (stock: string, name: string, close: number | null, type: string, subType: string | null) => ({ stock, name, close, change: 0.5, volume: 1000, market_cap: null, logo: `https://icons.brapi.dev/icons/${stock}.svg`, sector: null, type, subType });
  const page = {
    indexes: [{ stock: "^BVSP", name: "IBOVESPA" }],
    availableSectors: ["Finance"],
    stocks: [
      row("PETR4", "PETROBRAS PN", 38.5, "stock", "stock"),
      row("TAEE11", "TAESA UNT", 35.1, "stock", "unit"),
      row("HGLG11", "PATRIA LOG - FUNDO DE INVESTIMENTO IMOBILIARIO - RESPONSABILIDADE LIMITADA", 160.2, "fund", "fii"),
      row("KNCA11", "KINEA AGRO", 90, "fund", "fi-agro"),
      row("BOVA11", "ISHARES IBOVESPA", 130, "fund", "etf"),
      row("AAPL34", "APPLE DRN", 60.4, "bdr", "bdr"),
      row("petr3", "PETROBRAS ON", 41, "stock", "stock"),
    ],
    currentPage: 1,
    totalPages: 3,
    itemsPerPage: 2000,
    totalCount: 5200,
    hasNextPage: true,
  };
  const only = (stock: unknown) => parseB3Page({ stocks: [stock] }).assets;

  it("reads each kind of paper with its class and price", () => {
    expect(parseB3Page(page)).toEqual({
      pages: 3,
      assets: [
        { symbol: "PETR4", name: "PETROBRAS PN", class: "stock", price: 38.5, change: 0.005, sector: null },
        { symbol: "TAEE11", name: "TAESA UNT", class: "stock", price: 35.1, change: 0.005, sector: null },
        { symbol: "HGLG11", name: "PATRIA LOG", class: "fii", price: 160.2, change: 0.005, sector: null },
        { symbol: "KNCA11", name: "KINEA AGRO", class: "fii", price: 90, change: 0.005, sector: null },
        { symbol: "BOVA11", name: "ISHARES IBOVESPA", class: "etf", price: 130, change: 0.005, sector: null },
        { symbol: "AAPL34", name: "APPLE DRN", class: "bdr", price: 60.4, change: 0.005, sector: null },
        { symbol: "PETR3", name: "PETROBRAS ON", class: "stock", price: 41, change: 0.005, sector: null },
      ],
    });
  });

  it("leaves out the fractional market and what is not a paper", () => {
    expect(only(row("PETR4F", "PETROBRAS PN", 38.4, "stock", "stock"))).toEqual([]);
    expect(only(row("^BVSP", "IBOVESPA", 130000, "index", "index"))).toEqual([]);
    expect(only(row("PETRA123", "OPTION", 1, "stock", "stock"))).toEqual([]);
    expect(only(row("ABCD11", "UNKNOWN KIND", 1, "stock", "warrant"))).toEqual([]);
    for (const odd of [null, "PETR4", 4, {}, { stock: 12, subType: "stock" }, { stock: null }]) expect(only(odd)).toEqual([]);
  });

  it("takes a fund with no subtype as an FII", () => {
    expect(only(row("MXRF11", "MAXI RENDA", 10, "fund", null))).toEqual([{ symbol: "MXRF11", name: "MAXI RENDA", class: "fii", price: 10, change: 0.005, sector: null }]);
  });

  it("uses the code when the name is missing or says nothing", () => {
    expect(only({ stock: "VALE3", subType: "stock", close: 60 })).toEqual([{ symbol: "VALE3", name: "VALE3", class: "stock", price: 60, change: null, sector: null }]);
    expect(only(row("XPTO11", "FUNDO DE INVESTIMENTO IMOBILIÁRIO", 10, "fund", "fii"))[0].name).toBe("XPTO11");
  });

  it.each([null, 0, -1, "38.5", undefined, NaN])("has no price when the close is %s", (close) => {
    expect(only({ stock: "VALE3", name: "VALE ON", subType: "stock", close })).toEqual([{ symbol: "VALE3", name: "VALE ON", class: "stock", price: null, change: null, sector: null }]);
  });

  it("reads the change of the day as a fraction, and nothing when it is not a number", () => {
    const change = (value: unknown) => only({ stock: "VALE3", name: "VALE ON", subType: "stock", close: 60, change: value })[0].change;
    expect(change(-1.25)).toBeCloseTo(-0.0125, 12);
    expect(change(2)).toBeCloseTo(0.02, 12);
    expect(change(0)).toBe(0);
    for (const odd of [null, undefined, "1.5", NaN, Infinity]) expect(change(odd)).toBeNull();
  });

  it("takes the sector from the subsector, trimmed, and nothing when it is empty", () => {
    const sector = (value: unknown) => only({ stock: "VALE3", name: "VALE ON", subType: "stock", close: 60, sector: "Non-Energy Minerals", subsector: value })[0].sector;
    expect(sector("  Mineração  ")).toBe("Mineração");
    for (const odd of [null, undefined, "", "   ", 12]) expect(sector(odd)).toBeNull();
  });

  it("takes the subsector as it comes, only trimmed", () => {
    const sector = (value: string) => only({ stock: "RAIL3", name: "RUMO ON", subType: "stock", close: 20, subsector: value })[0].sector;
    expect(sector(" Transporte Ferroviário\t")).toBe("Transporte Ferroviário");
    expect(sector("Energia Elétrica")).toBe("Energia Elétrica");
    expect(sector("Log\ufffdstica")).toBe("Log\ufffdstica");
  });

  it("counts one page when the answer does not say", () => {
    expect(parseB3Page({ stocks: [] })).toEqual({ assets: [], pages: 1 });
  });

  it.each([null, undefined, "error", [], {}, { stocks: "none" }, { error: true, message: "Too many requests" }])("throws on %j", (body) => {
    expect(() => parseB3Page(body)).toThrow();
  });
});

describe("parseCryptoSearch", () => {
  it("keeps only the coins priced in dollars", () => {
    expect(
      parseCryptoSearch({
        count: 6,
        quotes: [
          { symbol: "BTC-USD", shortname: "Bitcoin USD", longname: "Bitcoin USD", quoteType: "CRYPTOCURRENCY", exchange: "CCC" },
          { symbol: "BTC-EUR", shortname: "Bitcoin EUR", quoteType: "CRYPTOCURRENCY" },
          { symbol: "BTC-USD", shortname: "A fund", quoteType: "ETF" },
          { symbol: "BTC=F", shortname: "Bitcoin Futures", quoteType: "FUTURE" },
          { symbol: "1INCH-USD", shortname: "1inch USD", quoteType: "CRYPTOCURRENCY" },
          { symbol: "NAMELESS-USD", quoteType: "CRYPTOCURRENCY" },
          { isYahooFinance: false, name: "A company" },
          null,
        ],
        news: [],
      }),
    ).toEqual([
      { symbol: "BTC", name: "Bitcoin", class: "crypto", price: null, change: null, sector: null },
      { symbol: "1INCH", name: "1inch", class: "crypto", price: null, change: null, sector: null },
      { symbol: "NAMELESS", name: "NAMELESS", class: "crypto", price: null, change: null, sector: null },
    ]);
  });

  it("is empty when nothing was found, and throws when it is not an answer", () => {
    expect(parseCryptoSearch({ quotes: [] })).toEqual([]);
    expect(parseCryptoSearch({})).toEqual([]);
    expect(() => parseCryptoSearch(null)).toThrow();
    expect(() => parseCryptoSearch("<html>")).toThrow();
  });
});

const chart = (result: unknown) => ({ chart: { result: result === null ? null : [result], error: null } });

describe("parseQuote", () => {
  const meta = { currency: "BRL", symbol: "PETR4.SA", exchangeName: "SAO", regularMarketTime: seconds("2026-12-14T20:07:00Z"), regularMarketPrice: 38.5, chartPreviousClose: 38, previousClose: 37 };

  it("reads the price, the day before and the time", () => {
    expect(parseQuote(chart({ meta }))).toEqual({ price: 38.5, previous: 38, at: "2026-12-14T20:07:00.000Z" });
  });

  it("turns another currency into reais", () => {
    expect(parseQuote(chart({ meta: { ...meta, regularMarketPrice: 100000, chartPreviousClose: 98000 } }), 5.5)).toMatchObject({ price: 550000, previous: 539000 });
  });

  it("goes without the day before when there is none", () => {
    expect(parseQuote(chart({ meta: { ...meta, chartPreviousClose: undefined } })).previous).toBe(37);
    expect(parseQuote(chart({ meta: { ...meta, chartPreviousClose: null, previousClose: 0 } })).previous).toBeNull();
  });

  it.each([
    ["an error", { chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } }],
    ["no result", { chart: { result: [], error: null } }],
    ["no meta", chart({})],
    ["no price", chart({ meta: { ...meta, regularMarketPrice: null } })],
    ["a price of zero", chart({ meta: { ...meta, regularMarketPrice: 0 } })],
    ["a price as text", chart({ meta: { ...meta, regularMarketPrice: "38.5" } })],
    ["null", null],
    ["text", "Too Many Requests"],
    ["a list", []],
  ])("throws on %s", (_, body) => {
    expect(() => parseQuote(body)).toThrow();
  });
});

describe("parseHistory", () => {
  // B3 opens at 13:00 UTC.
  const body = chart({
    meta: { currency: "BRL" },
    timestamp: ["2026-12-09T13:00:00Z", "2026-12-10T13:00:00Z", "2026-12-11T13:00:00Z"].map(seconds),
    events: { dividends: { "1": { amount: 0.35, date: seconds("2026-06-01T13:00:00Z") }, "2": { amount: 0.4, date: seconds("2026-12-10T13:00:00Z") }, "3": { amount: null, date: 1 }, "4": { amount: 1 } } },
    indicators: { quote: [{ close: [37.5, null, 38.5], open: [1, 2, 3] }] },
  });

  it("skips the days with no close and lists the dividends newest first", () => {
    expect(parseHistory(body)).toEqual({
      points: [
        { date: "2026-12-09", price: 37.5 },
        { date: "2026-12-11", price: 38.5 },
      ],
      dividends: [
        { date: "2026-12-10", amount: 0.4 },
        { date: "2026-06-01", amount: 0.35 },
      ],
    });
  });

  it("keeps one point a day, the last one", () => {
    const twice = chart({ timestamp: ["2026-12-11T13:00:00Z", "2026-12-11T20:00:00Z"].map(seconds), indicators: { quote: [{ close: [38, 39] }] } });
    expect(parseHistory(twice).points).toEqual([{ date: "2026-12-11", price: 39 }]);
  });

  it("turns the day in Brasília, or in UTC for the markets that never close", () => {
    const midnight = chart({ timestamp: [seconds("2026-12-11T00:00:00Z")], indicators: { quote: [{ close: [500000] }] } });
    expect(parseHistory(midnight).points[0].date).toBe("2026-12-10");
    expect(parseHistory(midnight, true).points[0].date).toBe("2026-12-11");
  });

  it("keeps every moment of the day, as ISO date and time, on the intraday ranges", () => {
    const day = chart({
      timestamp: ["2026-12-14T13:00:00Z", "2026-12-14T13:05:00Z", "2026-12-14T13:10:00Z", "2026-12-14T13:15:00Z"].map(seconds),
      events: { dividends: { "1": { amount: 0.4, date: seconds("2026-12-14T13:00:00Z") } } },
      indicators: { quote: [{ close: [38, 38.2, null, 38.1] }] },
    });
    const moments = [
      { date: "2026-12-14T13:00:00.000Z", price: 38 },
      { date: "2026-12-14T13:05:00.000Z", price: 38.2 },
      { date: "2026-12-14T13:15:00.000Z", price: 38.1 },
    ];
    expect(parseHistory(day, false, true)).toEqual({ points: moments, dividends: [{ date: "2026-12-14", amount: 0.4 }] });
    // The same with the coins' calendar, and one close a day without the flag.
    expect(parseHistory(day, true, true).points).toEqual(moments);
    expect(parseHistory(day).points).toEqual([{ date: "2026-12-14", price: 38.1 }]);
  });

  it("is empty when the period has nothing", () => {
    for (const result of [{ meta: {} }, { timestamp: [1], indicators: {} }, { timestamp: [1], indicators: { quote: [{}] } }, { timestamp: "x", events: { dividends: null } }]) expect(parseHistory(chart(result))).toEqual({ points: [], dividends: [] });
  });

  it.each([null, {}, { chart: null }, { chart: { result: null } }, "Too Many Requests"])("throws on %j", (bad) => {
    expect(() => parseHistory(bad)).toThrow();
  });
});

describe("parseRates", () => {
  it("reads the day and the percentage", () => {
    const rates = parseRates([
      { data: "11/12/2026", valor: "0.055131" },
      { data: "14/12/2026", valor: "-0.11" },
      { data: "15/12/2026", valor: "0.00" },
    ]);
    expect(rates.map((r) => r.date)).toEqual(["2026-12-11", "2026-12-14", "2026-12-15"]);
    expect(rates[0].value).toBeCloseTo(0.00055131, 12);
    expect(rates[1].value).toBeCloseTo(-0.0011, 12);
    expect(rates[2].value).toBe(0);
  });

  it("drops the rows it does not understand", () => {
    expect(parseRates([{ data: "2026-12-11", valor: "0.05" }, { data: "11/12/2026", valor: "" }, { data: "11/12/2026", valor: "0,05" }, { data: "11/12/2026" }, { valor: "1" }, null, "x"])).toEqual([]);
    expect(parseRates([])).toEqual([]);
  });

  it.each([null, {}, "<html>", { error: "Value(s) not found" }])("throws on %j", (body) => {
    expect(() => parseRates(body)).toThrow();
  });
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.parse("2026-12-14T15:00:00Z");

describe("store", () => {
  let q: Q;
  let test = 0;
  /** Every call that was not set up in the test fails: nothing here may reach the network. */
  const fake = () => {
    const refuse = async (): Promise<never> => {
      throw new Error("Unexpected call");
    };
    return {
      listB3: vi.fn<MarketDataProvider["listB3"]>(refuse),
      searchCrypto: vi.fn<MarketDataProvider["searchCrypto"]>(refuse),
      quote: vi.fn<MarketDataProvider["quote"]>(refuse),
      history: vi.fn<MarketDataProvider["history"]>(refuse),
      rates: vi.fn<MarketDataProvider["rates"]>(refuse),
    };
  };
  let provider: ReturnType<typeof fake>;
  const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

  beforeEach(async () => {
    // The memory of failures lives in the module: each test happens one day after the one before.
    vi.useFakeTimers({ toFake: ["Date"], now: START + test++ * 24 * HOUR });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", () => {
      throw new Error("The tests never use the network");
    });
    const db = createDb(":memory:");
    await migrate(db);
    q = sql(db);
    provider = fake();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("quotesOf", () => {
    const quote = (price: number): Quote => ({ price, previous: null, at: "2026-12-14T15:00:00.000Z" });
    const PETR4 = { class: "stock" as const, symbol: "PETR4" };
    const KEY = quoteKey("stock", "PETR4");
    const ask = async (refresh = true) => (await quotesOf(q, provider, [PETR4], refresh)).get(KEY);

    it("asks once and keeps the answer for 15 minutes", async () => {
      provider.quote.mockResolvedValueOnce(quote(38)).mockResolvedValueOnce(quote(39));
      expect(await ask()).toEqual({ data: quote(38), stale: false });
      wait(15 * MINUTE);
      expect(await ask()).toEqual({ data: quote(38), stale: false });
      expect(provider.quote).toHaveBeenCalledTimes(1);
      wait(1);
      expect(await ask()).toEqual({ data: quote(39), stale: false });
      expect(provider.quote).toHaveBeenCalledTimes(2);
      expect(provider.quote).toHaveBeenCalledWith("stock", "PETR4");
    });

    it("gives the last price, marked as old, when the provider fails", async () => {
      provider.quote.mockResolvedValueOnce(quote(38));
      await ask();
      wait(HOUR);
      provider.quote.mockRejectedValueOnce(new Error("429"));
      expect(await ask()).toEqual({ data: quote(38), stale: true });
    });

    it("leaves a provider that failed alone for a minute", async () => {
      provider.quote.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(quote(40));
      expect(await ask()).toBeUndefined();
      wait(MINUTE - 1);
      expect(await ask()).toBeUndefined();
      expect(provider.quote).toHaveBeenCalledTimes(1);
      wait(1);
      expect(await ask()).toEqual({ data: quote(40), stale: false });
    });

    it("only reads what is stored when it is not refreshing", async () => {
      expect(await ask(false)).toBeUndefined();
      provider.quote.mockResolvedValueOnce(quote(38));
      await ask();
      wait(HOUR);
      expect(await ask(false)).toEqual({ data: quote(38), stale: true });
      expect(provider.quote).toHaveBeenCalledTimes(1);
    });

    it("asks once for a paper in two accounts, keeps a coin apart from a paper, and survives one that fails", async () => {
      provider.quote.mockImplementation(async (assetClass, symbol) => {
        if (symbol === "FAIL3") throw new Error("404");
        return quote(assetClass === "crypto" ? 1 : 2);
      });
      const found = await quotesOf(q, provider, [PETR4, PETR4, { class: "crypto", symbol: "PETR4" }, { class: "stock", symbol: "FAIL3" }], true);
      expect(provider.quote).toHaveBeenCalledTimes(3);
      expect(Object.fromEntries([...found].map(([key, s]) => [key, s.data.price]))).toEqual({ [KEY]: 2, [quoteKey("crypto", "PETR4")]: 1 });
    });

    it("still answers when the cache cannot be written", async () => {
      provider.quote.mockResolvedValueOnce(quote(38));
      const locked: Q = { ...q, run: async () => Promise.reject(new Error("SQLITE_BUSY")) };
      expect((await quotesOf(locked, provider, [PETR4], true)).get(KEY)).toEqual({ data: quote(38), stale: false });
    });
  });

  describe("searchAssets", () => {
    const asset = (symbol: string, name: string, assetClass: MarketAsset["class"] = "stock"): MarketAsset => ({ symbol, name, class: assetClass, price: 10, change: null, sector: null });
    const symbols = async (text: string, assetClass: MarketAsset["class"] = "stock") => (await searchAssets(q, provider, assetClass, text))?.map((a) => a.symbol);

    it("gives the exact code first, then codes, names that start with it and names that have it", async () => {
      provider.listB3.mockResolvedValue([asset("ABCD3", "Banco Vale do Sul"), asset("EFGH3", "Vale Mais"), asset("VALE5", "Pref"), asset("VALE3", "Ord"), asset("XVAL3", "Nothing"), asset("ZZZZ3", "Other")]);
      expect(await symbols("vale3")).toEqual(["VALE3"]);
      expect(await symbols("  VALE ")).toEqual(["VALE5", "VALE3", "EFGH3", "ABCD3"]);
      expect(await symbols("val")).toEqual(["VALE5", "VALE3", "EFGH3", "ABCD3", "XVAL3"]);
      expect(await symbols("nope")).toEqual([]);
      // The list was asked for once.
      expect(provider.listB3).toHaveBeenCalledTimes(1);
    });

    it("ignores accents and case on both sides", async () => {
      provider.listB3.mockResolvedValue([asset("ITSA4", "Itaúsa PN"), asset("ELET3", "ELETROBRÁS")]);
      expect(await symbols("itausa")).toEqual(["ITSA4"]);
      expect(await symbols("ITAÚSA")).toEqual(["ITSA4"]);
      expect(await symbols("eletrobras")).toEqual(["ELET3"]);
    });

    it("stays in the class asked and stops at 20", async () => {
      provider.listB3.mockResolvedValue([asset("HGLG11", "Log", "fii"), ...Array.from({ length: 30 }, (_, i) => asset(`LOGG${i + 10}`, "Log"))]);
      expect(await symbols("log", "fii")).toEqual(["HGLG11"]);
      expect(await symbols("log")).toEqual(Array.from({ length: 20 }, (_, i) => `LOGG${i + 10}`));
    });

    it("is null when the list never came, and uses the old one when it fails later", async () => {
      provider.listB3.mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce([asset("VALE3", "Vale")]).mockRejectedValueOnce(new Error("500"));
      expect(await searchAssets(q, provider, "stock", "vale")).toBeNull();
      wait(MINUTE);
      expect(await symbols("vale")).toEqual(["VALE3"]);
      wait(13 * HOUR);
      expect(await symbols("vale")).toEqual(["VALE3"]);
      expect(provider.listB3).toHaveBeenCalledTimes(3);
    });

    it("asks for coins by the text, once for each, and not for an empty one", async () => {
      provider.searchCrypto.mockResolvedValue([asset("BTC", "Bitcoin", "crypto")]);
      expect(await symbols("  ", "crypto")).toEqual([]);
      expect(provider.searchCrypto).not.toHaveBeenCalled();
      expect(await symbols("Bitcóin", "crypto")).toEqual(["BTC"]);
      expect(await symbols("bitcoin ", "crypto")).toEqual(["BTC"]);
      expect(provider.searchCrypto.mock.calls).toEqual([["bitcoin"]]);
      provider.searchCrypto.mockRejectedValueOnce(new Error("timeout"));
      expect(await searchAssets(q, provider, "crypto", "ether")).toBeNull();
    });
  });

  it("keeps the history of each range for 6 hours", async () => {
    const history = { points: [{ date: "2026-12-11", price: 38 }], dividends: [] };
    const asset = { class: "stock" as const, symbol: "HIST3" };
    provider.history.mockResolvedValue(history);
    expect(await historyOf(q, provider, asset, "1m")).toEqual(history);
    await historyOf(q, provider, asset, "1m");
    expect(provider.history).toHaveBeenCalledTimes(1);
    await historyOf(q, provider, asset, "1y");
    expect(provider.history.mock.calls).toEqual([["stock", "HIST3", "1m"], ["stock", "HIST3", "1y"]]);
    wait(6 * HOUR + 1);
    provider.history.mockRejectedValue(new Error("down"));
    expect(await historyOf(q, provider, asset, "1m")).toEqual(history);
    expect(await historyOf(q, provider, { ...asset, symbol: "HIST4" }, "1m")).toBeNull();
  });

  it("keeps the intraday history for 15 minutes only", async () => {
    const asset = { class: "stock" as const, symbol: "HIST3" };
    const day = (price: number): History => ({ points: [{ date: "2026-12-14T13:00:00.000Z", price }], dividends: [] });
    provider.history.mockResolvedValueOnce(day(38)).mockResolvedValueOnce(day(39)).mockResolvedValueOnce(day(40)).mockResolvedValueOnce(day(41));
    expect(await historyOf(q, provider, asset, "1d")).toEqual(day(38));
    wait(15 * MINUTE);
    expect(await historyOf(q, provider, asset, "1d")).toEqual(day(38));
    wait(1);
    expect(await historyOf(q, provider, asset, "1d")).toEqual(day(39));
    expect(await historyOf(q, provider, asset, "1w")).toEqual(day(40));
    wait(15 * MINUTE + 1);
    expect(await historyOf(q, provider, asset, "1w")).toEqual(day(41));
    expect(provider.history.mock.calls).toEqual([
      ["stock", "HIST3", "1d"],
      ["stock", "HIST3", "1d"],
      ["stock", "HIST3", "1w"],
      ["stock", "HIST3", "1w"],
    ]);
  });

  describe("quoteOf", () => {
    const asset = { class: "stock" as const, symbol: "QUOT3" };
    const quote = (price: number): Quote => ({ price, previous: 30, at: "2026-12-14T15:00:00.000Z" });

    it("asks the market and keeps the answer", async () => {
      provider.quote.mockResolvedValueOnce(quote(31));
      expect(await quoteOf(q, provider, asset)).toEqual({ data: quote(31), stale: false });
      expect(await quoteOf(q, provider, asset)).toEqual({ data: quote(31), stale: false });
      expect(provider.quote.mock.calls).toEqual([["stock", "QUOT3"]]);
    });

    it("is null when the market fails and nothing is stored, and the old price after", async () => {
      provider.quote.mockRejectedValueOnce(new Error("404"));
      expect(await quoteOf(q, provider, asset)).toBeNull();
      wait(MINUTE);
      provider.quote.mockResolvedValueOnce(quote(31));
      await quoteOf(q, provider, asset);
      wait(HOUR);
      provider.quote.mockRejectedValueOnce(new Error("429"));
      expect(await quoteOf(q, provider, asset)).toEqual({ data: quote(31), stale: true });
    });
  });

  describe("closeOn", () => {
    const TODAY = "2026-12-14";
    const asset = { class: "stock" as const, symbol: "CLOS3" };
    const history = (...points: [string, number][]): History => ({ points: points.map(([date, price]) => ({ date, price })), dividends: [] });
    /** Answers every range with the same days, so only the range asked tells them apart. */
    const answer = (h: History) => provider.history.mockResolvedValue(h);
    const rangeFor = async (date: string) => {
      provider.history.mockClear();
      await closeOn(q, provider, { ...asset, symbol: `R${date.replaceAll("-", "").slice(2)}` }, date, TODAY);
      return provider.history.mock.calls[0][2];
    };

    it("picks the shortest range that reaches the day", async () => {
      answer(history());
      expect(await rangeFor("2026-12-14")).toBe("1m");
      expect(await rangeFor("2026-11-19")).toBe("1m");
      expect(await rangeFor("2026-11-18")).toBe("1y");
      expect(await rangeFor("2025-12-19")).toBe("1y");
      expect(await rangeFor("2025-12-18")).toBe("5y");
      expect(await rangeFor("2022-01-09")).toBe("5y");
      expect(await rangeFor("2022-01-08")).toBe("max");
      expect(await rangeFor("1999-01-04")).toBe("max");
    });

    it("gives the close of the day asked", async () => {
      answer(history(["2026-12-09", 37], ["2026-12-10", 38], ["2026-12-11", 39]));
      expect(await closeOn(q, provider, asset, "2026-12-10", TODAY)).toEqual({ date: "2026-12-10", price: 38 });
    });

    it("takes the last close before a weekend or a holiday", async () => {
      // 2026-11-20 is the Dia da Consciência Negra, a Friday; 12-12 and 12-13 are a weekend.
      answer(history(["2026-11-19", 30], ["2026-11-23", 31], ["2026-12-11", 39], [TODAY, 40]));
      expect(await closeOn(q, provider, asset, "2026-11-20", TODAY)).toEqual({ date: "2026-11-19", price: 30 });
      expect(await closeOn(q, provider, asset, "2026-11-22", TODAY)).toEqual({ date: "2026-11-19", price: 30 });
      expect(await closeOn(q, provider, asset, "2026-12-12", TODAY)).toEqual({ date: "2026-12-11", price: 39 });
      expect(await closeOn(q, provider, asset, "2026-12-13", TODAY)).toEqual({ date: "2026-12-11", price: 39 });
      // One range was asked once.
      expect(provider.history).toHaveBeenCalledTimes(1);
    });

    it("is null before the history starts, and when it never came", async () => {
      answer(history(["2026-11-19", 30], ["2026-11-23", 31]));
      expect(await closeOn(q, provider, asset, "2026-11-18", TODAY)).toBeNull();
      provider.history.mockRejectedValue(new Error("404"));
      expect(await closeOn(q, provider, { ...asset, symbol: "NONE3" }, "2026-12-10", TODAY)).toBeNull();
    });
  });

  describe("browseAssets", () => {
    const asset = (symbol: string, name: string, assetClass: MarketAsset["class"] = "stock"): MarketAsset => ({ symbol, name, class: assetClass, price: 10, change: 0.01, sector: "Bancos" });
    const coin = (symbol: string, name: string): MarketAsset => ({ symbol, name, class: "crypto", price: null, change: null, sector: null });
    const STOCKS = Array.from({ length: 5 }, (_, i) => asset(`STK${i}3`, `Stock ${i}`));
    const LIST = [STOCKS[0], asset("HGLG11", "Patria Log", "fii"), ...STOCKS.slice(1), asset("BOVA11", "Ishares Bova", "etf")];
    const page = async (assetClass: MarketAsset["class"], text: string, offset: number, limit: number) => {
      const found = await browseAssets(q, provider, assetClass, text, offset, limit);
      return found && { symbols: found.assets.map((a) => a.symbol), total: found.total };
    };

    it("pages through the papers of a class in the order of the list", async () => {
      provider.listB3.mockResolvedValue(LIST);
      expect(await page("stock", "", 0, 2)).toEqual({ symbols: ["STK03", "STK13"], total: 5 });
      expect(await page("stock", "", 2, 2)).toEqual({ symbols: ["STK23", "STK33"], total: 5 });
      expect(await page("stock", "", 4, 2)).toEqual({ symbols: ["STK43"], total: 5 });
      expect(await page("stock", "", 10, 2)).toEqual({ symbols: [], total: 5 });
      expect(await page("fii", "", 0, 10)).toEqual({ symbols: ["HGLG11"], total: 1 });
      expect(await page("bdr", "", 0, 10)).toEqual({ symbols: [], total: 0 });
      expect(provider.listB3).toHaveBeenCalledTimes(1);
      expect((await browseAssets(q, provider, "stock", "", 0, 1))!.assets[0]).toEqual(STOCKS[0]);
    });

    it("filters by text in the class, ignoring accents and case, past the 20 of the search", async () => {
      provider.listB3.mockResolvedValue([asset("ITSA4", "Itaúsa PN"), asset("ITUB4", "Itaú Unibanco"), asset("ITSA11", "Itaúsa", "fii"), ...Array.from({ length: 25 }, (_, i) => asset(`BANK${i + 10}`, "Banco"))]);
      expect(await page("stock", " ITAÚ ", 0, 10)).toEqual({ symbols: ["ITSA4", "ITUB4"], total: 2 });
      expect(await page("stock", "itausa", 0, 10)).toEqual({ symbols: ["ITSA4"], total: 1 });
      expect(await page("fii", "itausa", 0, 10)).toEqual({ symbols: ["ITSA11"], total: 1 });
      // "Itaú Unibanco" has the text only in the middle of the name: it comes after the names that start with it.
      expect(await page("stock", "banco", 20, 10)).toEqual({ symbols: ["BANK30", "BANK31", "BANK32", "BANK33", "BANK34", "ITUB4"], total: 26 });
    });

    it("is null when the list never came and nothing is stored, and uses the stored one when the provider fails", async () => {
      provider.listB3.mockRejectedValueOnce(new Error("500"));
      expect(await browseAssets(q, provider, "stock", "", 0, 10)).toBeNull();
      expect(await browseAssets(q, provider, "stock", "stk", 0, 10)).toBeNull();
      wait(MINUTE);
      provider.listB3.mockResolvedValueOnce(LIST);
      await browseAssets(q, provider, "stock", "", 0, 10);
      wait(13 * HOUR);
      provider.listB3.mockRejectedValueOnce(new Error("500"));
      expect(await page("stock", "", 0, 10)).toEqual({ symbols: STOCKS.map((s) => s.symbol), total: 5 });
    });

    it("shows the curated coins with nothing typed, without asking the search", async () => {
      const all = await browseAssets(q, provider, "crypto", "  ", 0, 100);
      expect(all).toEqual({ assets: LISTED_COINS.map((c) => coin(c.symbol, c.name)), total: LISTED_COINS.length });
      expect(await page("crypto", "", 2, 2)).toEqual({ symbols: LISTED_COINS.slice(2, 4).map((c) => c.symbol), total: LISTED_COINS.length });
      expect(provider.searchCrypto).not.toHaveBeenCalled();
      expect(provider.listB3).not.toHaveBeenCalled();
    });

    it("puts the curated coins that match first, then the search, with no coin twice", async () => {
      provider.searchCrypto.mockResolvedValue([coin("BTC", "Bitcoin"), coin("WBTC", "Wrapped Bitcoin"), coin("BCH", "Bitcoin Cash"), coin("BTCB", "Bitcoin BEP2")]);
      expect(await page("crypto", " Bitcóin ", 0, 10)).toEqual({ symbols: ["BTC", "BCH", "WBTC", "BTCB"], total: 4 });
      expect(provider.searchCrypto.mock.calls).toEqual([["bitcoin"]]);
    });

    it("keeps the curated coins that match when the search fails", async () => {
      provider.searchCrypto.mockRejectedValue(new Error("timeout"));
      expect(await page("crypto", "ethereum", 0, 10)).toEqual({ symbols: ["ETH", "ETC"], total: 2 });
      expect(await page("crypto", "zzzz", 0, 10)).toEqual({ symbols: [], total: 0 });
    });
  });

  describe("storedB3", () => {
    it("reads the stored list by code, even an old one, and never asks the provider", async () => {
      expect(await storedB3(q)).toEqual(new Map());
      const petr = { symbol: "PETR4", name: "Petrobras", class: "stock", price: 38.5, change: -0.01, sector: "Petróleo" } satisfies MarketAsset;
      await q.run("INSERT INTO market_cache (key, payload, fetched_at) VALUES ('b3-list:v2', ?, 0)", [JSON.stringify([petr])]);
      expect(await storedB3(q)).toEqual(new Map([["PETR4", petr]]));
      expect(provider.listB3).not.toHaveBeenCalled();
    });
  });

  describe("refreshRates", () => {
    const TODAY = "2026-12-14";
    /** Answers the first day of the window. */
    const answer = () => provider.rates.mockImplementation(async (_, from) => [{ date: from, value: 0.0005 }]);
    const seed = (series: string, ...dates: string[]) => Promise.all(dates.map((date) => q.run("INSERT INTO market_rates (series, date, value) VALUES (?, ?, 0.001)", [series, date])));

    it("fetches from a month before the first move up to today, and not again for 6 hours", async () => {
      answer();
      await refreshRates(q, provider, { cdi: "2026-11-30" }, TODAY);
      expect(provider.rates.mock.calls).toEqual([["cdi", "2026-10-30", TODAY]]);
      expect(await readRates(q)).toEqual({ cdi: [{ date: "2026-10-30", value: 0.0005 }], selic: [], ipca: [], savings: [] });
      wait(6 * HOUR);
      await refreshRates(q, provider, { cdi: "2026-11-30" }, TODAY);
      expect(provider.rates).toHaveBeenCalledTimes(1);
    });

    it("fetches only the gaps before and after what it has", async () => {
      answer();
      await seed("cdi", "2026-11-02", "2026-12-10");
      await seed("selic", "2020-01-01");
      await refreshRates(q, provider, { cdi: "2026-11-01" }, TODAY);
      expect(provider.rates.mock.calls).toEqual([
        ["cdi", "2026-10-01", "2026-11-01"],
        ["cdi", "2026-12-11", TODAY],
      ]);
      expect((await readRates(q)).cdi).toEqual([
        { date: "2026-10-01", value: 0.0005 },
        { date: "2026-11-02", value: 0.001 },
        { date: "2026-12-10", value: 0.001 },
        { date: "2026-12-11", value: 0.0005 },
      ]);
    });

    it("asks for nothing when it has it all", async () => {
      await seed("cdi", "2026-10-01", TODAY);
      await refreshRates(q, provider, { cdi: "2026-11-01" }, TODAY);
      expect(provider.rates).not.toHaveBeenCalled();
    });

    it("goes back at once for an older investment", async () => {
      answer();
      await refreshRates(q, provider, { cdi: "2026-11-01" }, TODAY);
      provider.rates.mockClear();
      await refreshRates(q, provider, { cdi: "2026-06-01" }, TODAY);
      expect(provider.rates.mock.calls[0]).toEqual(["cdi", "2026-05-01", "2026-09-30"]);
    });

    it("splits more than ten years, with no day missing or repeated", async () => {
      answer();
      await refreshRates(q, provider, { cdi: "2000-02-01" }, TODAY);
      const windows = provider.rates.mock.calls.map(([, from, until]) => [from, until]);
      expect(windows[0][0]).toBe("2000-01-01");
      expect(windows.at(-1)![1]).toBe(TODAY);
      for (const [from, until] of windows) expect((Date.parse(until) - Date.parse(from)) / (24 * HOUR)).toBeLessThan(3652);
      for (let i = 1; i < windows.length; i++) expect(Date.parse(windows[i][0]) - Date.parse(windows[i - 1][1])).toBe(24 * HOUR);
    });

    it("stores nothing when one of the windows fails, and one series does not stop the other", async () => {
      provider.rates.mockImplementation(async (series, from) => {
        if (series === "cdi" && from > "2010-01-01") throw new Error("503");
        return [{ date: from, value: 0.0005 }];
      });
      await refreshRates(q, provider, { cdi: "2005-02-01", ipca: "2026-12-01" }, TODAY);
      expect(await readRates(q)).toMatchObject({ cdi: [], ipca: [{ date: "2026-10-31", value: 0.0005 }] });
    });

    it("stores a long answer whole", async () => {
      const many = Array.from({ length: 450 }, (_, i) => ({ date: new Date(Date.parse("2025-01-01") + i * 24 * HOUR).toISOString().slice(0, 10), value: i / 1e6 }));
      provider.rates.mockResolvedValue([...many]);
      await refreshRates(q, provider, { selic: "2025-02-01" }, TODAY);
      expect((await readRates(q)).selic).toEqual(many);
    });
  });
});
