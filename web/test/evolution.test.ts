import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SeriesPoint } from "@/domain/portfolio";
import { readEvolution } from "@/server/evolution";
import { addMove, createInvestment, createInvestmentAccount, readPortfolio, refreshMarket, seriesHoldings, type InvestmentInput, type InvestmentMoveInput, type MoneySide } from "@/server/investments";
import type { History, MarketAsset, MarketDataProvider, Quote } from "@/server/market/types";
import { saveAccount } from "@/server/mutations";
import { createDb, migrate, sql, type Q } from "@/server/sql";

// Calendar used below: 2026-12-14 (today) is a Monday, 2026-12-01 a Tuesday, 2026-12-07 a Monday and 2026-12-11 a Friday.
const TODAY = "2026-12-14";

let q: Q;
let broker: number;
let provider: ReturnType<typeof fakeProvider>;
let test = 0;

/** Every call that was not set up in the test fails: nothing here may reach the network. */
function fakeProvider() {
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
}

const here: MoneySide = { type: "here" };
const before: MoneySide = { type: "before" };
const stock = (symbol: string): InvestmentInput => ({ account_id: broker, class: "stock", name: `${symbol} name`, symbol, product: null, terms: null });
const crypto = (symbol: string): InvestmentInput => ({ account_id: broker, class: "crypto", name: symbol, symbol, product: null, terms: null });
const cdb = (): InvestmentInput => ({ account_id: broker, class: "fixed", name: "CDB Banco X", symbol: null, product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } });
const buy = (date: string, amount_cents: number, quantity: number | null): InvestmentMoveInput => ({ kind: "buy", date, amount_cents, quantity, side: before });
const sell = (date: string, amount_cents: number, quantity: number | null): InvestmentMoveInput => ({ kind: "sell", date, amount_cents, quantity, side: here });
const dividend = (date: string, amount_cents: number): InvestmentMoveInput => ({ kind: "dividend", date, amount_cents, quantity: null, side: here });
const create = (input: InvestmentInput, first: InvestmentMoveInput) => createInvestment(q, input, first, TODAY);
const move = (id: number, input: InvestmentMoveInput) => addMove(q, id, input, TODAY);

const history = (...points: [string, number][]): History => ({ points: points.map(([date, price]) => ({ date, price })), dividends: [] });
/** The history of each symbol; the others fail. */
const histories = (by: Record<string, History>) =>
  provider.history.mockImplementation(async (_, symbol) => {
    if (by[symbol]) return by[symbol];
    throw new Error("404");
  });
const seedRates = (series: string, value: number, ...dates: string[]) => Promise.all(dates.map((date) => q.run("INSERT INTO market_rates (series, date, value) VALUES (?, ?, ?)", [series, date, value])));
const evolution = async (range: Parameters<typeof readEvolution>[2]) => (await readEvolution(q, provider, range, TODAY))!;
/** [moment, value, cost, money put in minus money taken out]. */
const values = (points: SeriesPoint[]) => points.map((p) => [p.at, p.value_cents, p.cost_cents, p.flow_cents]);

beforeEach(async () => {
  // The memory of failures lives in the store module: each test happens two minutes after the one before, past its retry wait.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(`${TODAY}T13:00:00Z`) + test++ * 2 * 60_000 });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", () => {
    throw new Error("The tests never use the network");
  });
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  provider = fakeProvider();
  await saveAccount(q, { name: "Corrente", initial_balance_cents: 1000000 });
  broker = await createInvestmentAccount(q, { name: "Corretora", institution: null, color: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("readEvolution", () => {
  it("is null while nothing is invested", async () => {
    expect(await readEvolution(q, provider, "1m", TODAY)).toBeNull();
    expect(provider.history).not.toHaveBeenCalled();
  });

  it("starts at the first move when the range is wider, and ends today", async () => {
    await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    histories({ PETR4: history(["2026-11-20", 95], ["2026-12-01", 100], ["2026-12-02", 105], ["2026-12-11", 110]) });
    const e = await evolution("1y");
    expect(values(e.points)).toEqual([
      ["2026-12-01", 100000, 100000, 100000],
      ["2026-12-02", 105000, 100000, 100000],
      ["2026-12-11", 110000, 100000, 100000],
      [TODAY, 110000, 100000, 100000],
    ]);
    expect(e).toMatchObject({ change_cents: 10000, change_ratio: 0.1, partial: false });
    expect(provider.history.mock.calls).toEqual([["stock", "PETR4", "1y"]]);
  });

  it("starts at the range when the investment is older", async () => {
    await create(stock("PETR4"), buy("2026-01-05", 100000, 10));
    // 1m goes back 31 days, to 2026-11-13.
    histories({ PETR4: history(["2026-11-12", 90], ["2026-11-13", 95], ["2026-12-11", 100]) });
    const e = await evolution("1m");
    expect(values(e.points)).toEqual([
      ["2026-11-13", 95000, 100000, 100000],
      ["2026-12-11", 100000, 100000, 100000],
      [TODAY, 100000, 100000, 100000],
    ]);
    expect(e.change_cents).toBe(5000);
    expect(e.change_ratio).toBeCloseTo(5000 / 95000, 12);
  });

  it("does not count a buy in the middle of the range as a gain", async () => {
    const id = await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    await move(id, buy("2026-12-02", 105000, 10));
    histories({ PETR4: history(["2026-12-01", 100], ["2026-12-02", 105], ["2026-12-11", 110]) });
    const e = await evolution("1m");
    expect(values(e.points)).toEqual([
      ["2026-12-01", 100000, 100000, 100000],
      ["2026-12-02", 210000, 205000, 205000],
      ["2026-12-11", 220000, 205000, 205000],
      [TODAY, 220000, 205000, 205000],
    ]);
    // 10 shares from 100 to 110 and 10 from 105 to 110: (220000 - 100000) - (205000 - 100000).
    expect(e.change_cents).toBe(15000);
    // Over what was there at the start plus what was put in: 100000 + 105000.
    expect(e.change_ratio).toBeCloseTo(15000 / 205000, 12);
  });

  it("follows what is left after a sell inside the range and keeps the gain it took", async () => {
    const id = await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    await move(id, sell("2026-12-02", 52500, 5));
    histories({ PETR4: history(["2026-12-01", 100], ["2026-12-02", 105], ["2026-12-11", 110]) });
    const e = await evolution("1m");
    // 52500 taken out of the 100000 put in leaves a flow of 47500.
    expect(values(e.points)).toEqual([
      ["2026-12-01", 100000, 100000, 100000],
      ["2026-12-02", 52500, 50000, 47500],
      ["2026-12-11", 55000, 50000, 47500],
      [TODAY, 55000, 50000, 47500],
    ]);
    // 10 shares from 100 to 105, then the 5 left from 105 to 110: 5000 + 2500, over the 100000 of the start.
    expect(e).toMatchObject({ change_cents: 7500, change_ratio: 0.075 });
  });

  it("counts a paper with no history by its cost and says the line is partial", async () => {
    await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    await create(stock("VALE3"), buy("2026-12-01", 50000, 5));
    histories({ PETR4: history(["2026-12-01", 100], ["2026-12-11", 110]) });
    const e = await evolution("1m");
    expect(values(e.points)).toEqual([
      ["2026-12-01", 150000, 150000, 150000],
      ["2026-12-11", 160000, 150000, 150000],
      [TODAY, 160000, 150000, 150000],
    ]);
    expect(e.partial).toBe(true);
    expect(e.change_cents).toBe(10000);
    expect(e.change_ratio).toBeCloseTo(10000 / 150000, 12);
  });

  it("is partial also when the history came empty", async () => {
    await create(crypto("BTC"), buy("2026-12-01", 100000, 0.5));
    histories({ BTC: history() });
    const e = await evolution("1m");
    expect(e.partial).toBe(true);
    // With no quoted moment, one point a day from the first move to today, all by the cost.
    expect(e.points).toHaveLength(14);
    expect(e.points.every((p) => p.value_cents === 100000 && p.cost_cents === 100000 && p.flow_cents === 100000)).toBe(true);
    expect(e).toMatchObject({ change_cents: 0, change_ratio: 0 });
  });

  it("grows renda fixa one point a day, with no history asked", async () => {
    await create(cdb(), buy("2026-12-07", 100000, null));
    await seedRates("cdi", 0.001, "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11");
    const e = await evolution("1m");
    // Business days with a rate before each day: 0 on 12-07, then 1 to 5, and still 5 over the weekend and today.
    const grown = [0, 1, 2, 3, 4, 5, 5, 5].map((n) => Math.round(100000 * 1.001 ** n));
    expect(e.points.map((p) => p.at)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", TODAY]);
    expect(e.points.map((p) => p.value_cents)).toEqual(grown);
    expect(e.points.every((p) => p.cost_cents === 100000 && p.flow_cents === 100000)).toBe(true);
    expect(e).toMatchObject({ change_cents: grown.at(-1)! - 100000, change_ratio: (grown.at(-1)! - 100000) / 100000, partial: false });
    expect(provider.history).not.toHaveBeenCalled();
  });

  it("takes one point a week over the long ranges with no quoted investment", async () => {
    await create(cdb(), buy("2026-01-05", 100000, null));
    const e = await evolution("5y");
    const days = e.points.map((p) => p.at);
    expect(days.at(-1)).toBe(TODAY);
    expect(days[0] >= "2026-01-05" && days[0] < "2026-01-12").toBe(true);
    for (let i = 1; i < days.length; i++) expect(Date.parse(days[i]) - Date.parse(days[i - 1])).toBe(7 * 86_400_000);
  });

  it("uses the moments of the day on the intraday ranges, with no point added for today", async () => {
    await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    histories({ PETR4: history(["2026-12-14T13:00:00.000Z", 100], ["2026-12-14T13:05:00.000Z", 101], ["2026-12-14T13:10:00.000Z", 99.5]) });
    const e = await evolution("1d");
    expect(values(e.points)).toEqual([
      ["2026-12-14T13:00:00.000Z", 100000, 100000, 100000],
      ["2026-12-14T13:05:00.000Z", 101000, 100000, 100000],
      ["2026-12-14T13:10:00.000Z", 99500, 100000, 100000],
    ]);
    expect(e).toMatchObject({ change_cents: -500, change_ratio: -0.005 });
    expect(provider.history.mock.calls).toEqual([["stock", "PETR4", "1d"]]);
  });

  it("joins the moments of every paper, counting each one from its first buy", async () => {
    await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    await create(stock("VALE3"), buy("2026-12-10", 50000, 10));
    histories({ PETR4: history(["2026-12-01", 100], ["2026-12-11", 110]), VALE3: history(["2026-12-09", 40], ["2026-12-10", 50], ["2026-12-11", 60]) });
    const e = await evolution("1m");
    expect(values(e.points)).toEqual([
      ["2026-12-01", 100000, 100000, 100000],
      ["2026-12-09", 100000, 100000, 100000],
      ["2026-12-10", 150000, 150000, 150000],
      ["2026-12-11", 170000, 150000, 150000],
      [TODAY, 170000, 150000, 150000],
    ]);
    // PETR4 earned 10000 and VALE3 10000; the second buy is not a gain. Base: 100000 + 50000 put in.
    expect(e.change_cents).toBe(20000);
    expect(e.change_ratio).toBeCloseTo(20000 / 150000, 12);
  });
});

describe("seriesHoldings", () => {
  it("gives each investment with its moves in order, the cost of each sell fixed, and the first day", async () => {
    const petr = await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    await move(petr, dividend("2026-12-03", 500));
    await move(petr, sell("2026-12-04", 60000, 5));
    const fixed = await create(cdb(), buy("2026-11-10", 20000, null));
    const all = await seriesHoldings(q);
    expect(all).toEqual([
      {
        key: String(petr),
        class: "stock",
        terms: null,
        asset: { class: "stock", symbol: "PETR4" },
        first: "2026-12-01",
        moves: [
          { kind: "buy", date: "2026-12-01", quantity: 10, amount_cents: 100000, closes: false, cost_out_cents: null },
          { kind: "dividend", date: "2026-12-03", quantity: null, amount_cents: 500, closes: false, cost_out_cents: null },
          { kind: "sell", date: "2026-12-04", quantity: 5, amount_cents: 60000, closes: false, cost_out_cents: 50000 },
        ],
      },
      {
        key: String(fixed),
        class: "fixed",
        terms: { index: "cdi", rate: 1, maturity: null },
        asset: null,
        first: "2026-11-10",
        moves: [{ kind: "buy", date: "2026-11-10", quantity: null, amount_cents: 20000, closes: false, cost_out_cents: null }],
      },
    ]);
  });
});

describe("readPortfolio, market fields", () => {
  const quote = (price: number, previous: number | null): Quote => ({ price, previous, at: `${TODAY}T15:00:00.000Z` });
  const asset = (symbol: string, sector: string | null): MarketAsset => ({ symbol, name: symbol, class: "stock", price: 10, change: null, sector });
  const holding = async (id: number) => (await readPortfolio(q, provider, TODAY))!.holdings.find((h) => h.id === id)!;

  it("adds the dividends of the last 12 months, also of a closed investment", async () => {
    const open = await create(stock("PETR4"), buy("2025-12-01", 100000, 10));
    await move(open, dividend("2025-12-14", 1000));
    await move(open, dividend("2025-12-15", 200));
    await move(open, dividend(TODAY, 30));
    const gone = await create(stock("VALE3"), buy("2026-01-05", 10000, 1));
    await move(gone, dividend("2026-02-10", 7));
    await move(gone, sell("2026-03-02", 10000, 1));
    expect(await readPortfolio(q, provider, TODAY)).toMatchObject({ dividends_cents: 1237, dividends_12m_cents: 237 });
  });

  it("gives the close of the day before and the change of the price", async () => {
    const up = await create(stock("PETR4"), buy("2026-12-01", 100000, 10));
    const none = await create(stock("VALE3"), buy("2026-12-01", 10000, 1));
    const unknown = await create(stock("ITUB4"), buy("2026-12-01", 10000, 1));
    provider.quote.mockImplementation(async (_, symbol) => {
      if (symbol === "PETR4") return quote(38.5, 35);
      if (symbol === "VALE3") return quote(60, null);
      throw new Error("404");
    });
    await refreshMarket(q, provider, TODAY);
    expect(await holding(up)).toMatchObject({ price: 38.5, previous_price: 35, day_cents: 3500 });
    expect((await holding(up)).day_ratio).toBeCloseTo(0.1, 12);
    expect(await holding(none)).toMatchObject({ price: 60, previous_price: null, day_ratio: null, day_cents: null });
    expect(await holding(unknown)).toMatchObject({ price: null, previous_price: null, day_ratio: null });
  });

  it("takes the sector from the stored B3 list, even an old one, without asking the provider", async () => {
    const petr = await create(stock("PETR4"), buy("2026-12-01", 10000, 1));
    const nosector = await create(stock("ITUB4"), buy("2026-12-01", 10000, 1));
    const missing = await create(stock("ABCD3"), buy("2026-12-01", 10000, 1));
    const btc = await create(crypto("BTC"), buy("2026-12-01", 10000, 0.01));
    const fixed = await create(cdb(), buy("2026-12-01", 10000, null));
    expect((await holding(petr)).sector).toBeNull();

    await q.run("INSERT INTO market_cache (key, payload, fetched_at) VALUES ('b3-list:v2', ?, 0)", [JSON.stringify([asset("PETR4", "Petróleo, Gás e Biocombustíveis"), asset("ITUB4", null)])]);
    expect((await holding(petr)).sector).toBe("Petróleo, Gás e Biocombustíveis");
    expect((await holding(nosector)).sector).toBeNull();
    expect((await holding(missing)).sector).toBeNull();
    expect((await holding(btc)).sector).toBe("Criptomoedas");
    expect((await holding(fixed)).sector).toBeNull();
    expect(provider.listB3).not.toHaveBeenCalled();
  });
});
