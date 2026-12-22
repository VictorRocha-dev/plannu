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
  return { apiFetch: vi.fn(), ApiError, requireUser: vi.fn(), revalidatePath: vi.fn(), afterTasks: [] as (() => unknown)[] };
});
vi.mock("../src/server/api-client", () => ({ apiFetch: mocks.apiFetch, ApiError: mocks.ApiError }));
vi.mock("next/server", () => ({ after: (task: () => unknown) => mocks.afterTasks.push(task) }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({
  requireUser: mocks.requireUser,
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

import {
  addInvestmentMoveAction,
  createInvestmentAccountAction,
  createInvestmentAction,
  deleteInvestmentAction,
  deleteInvestmentMoveAction,
  saveInvestmentAccountsAction,
  updateInvestmentAction,
} from "../src/server/api/investments-actions";
import { loadPortfolio, readEvolution } from "../src/server/api/investments";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const INVESTMENT = "33333333-3333-4333-8333-333333333333";
const MOVE = "44444444-4444-4444-8444-444444444444";

const holdingPayload = {
  id: INVESTMENT,
  accountId: ACCOUNT,
  accountName: "XP",
  assetClass: "STOCK",
  name: "Petrobras",
  symbol: "PETR4",
  product: null,
  terms: null,
  quantity: 100,
  averagePrice: 30.5,
  price: 38.2,
  previousPrice: 37.9,
  priceState: "OLD",
  priceAt: "2026-12-18T20:00:00Z",
  costCents: 305000,
  valueCents: 382000,
  resultCents: 77000,
  dayCents: 3000,
  dayRatio: 0.0079,
  sector: "Petróleo",
  realizedCents: 0,
  dividendsCents: 1200,
  closed: false,
  valuedOn: null,
  moves: [
    { id: MOVE, kind: "SELL", date: "2026-11-02", quantity: 10, amountCents: 38000, closes: false, costOutCents: 30500, otherAccount: "Nubank", gainCents: 7500 },
    { id: OTHER, kind: "BUY", date: "2026-01-02", quantity: 110, amountCents: 335500, closes: false, costOutCents: null, otherAccount: null, gainCents: null },
  ],
};
const fixedPayload = {
  ...holdingPayload,
  id: OTHER,
  assetClass: "FIXED",
  name: "CDB Banco X",
  symbol: null,
  product: "CDB",
  terms: { index: "CDI", rate: 1.1, maturity: "2028-01-10" },
  quantity: 1,
  averagePrice: null,
  price: null,
  previousPrice: null,
  priceState: "NONE",
  priceAt: null,
  dayCents: null,
  dayRatio: null,
  sector: null,
  valuedOn: "2026-12-01",
  moves: [],
};
const portfolioPayload = {
  accounts: [{ id: ACCOUNT, name: "XP", institution: "XP Investimentos", color: "#112233", balanceCents: 5000, includeInTotal: false, archived: false }],
  holdings: [holdingPayload, fixedPayload],
  valueCents: 382000,
  costCents: 305000,
  resultCents: 77000,
  dividendsCents: 1200,
  dividends12mCents: 900,
  dayCents: 3000,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.afterTasks.length = 0;
  mocks.requireUser.mockResolvedValue({});
});

describe("loadPortfolio", () => {
  it("maps the API portfolio to the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue(portfolioPayload);
    const portfolio = await loadPortfolio({ wait: false });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments");
    expect(portfolio?.accounts).toEqual([{ id: ACCOUNT, name: "XP", institution: "XP Investimentos", color: "#112233", balance_cents: 5000, include_in_total: 0, archived: 0 }]);
    expect(portfolio).toMatchObject({ value_cents: 382000, cost_cents: 305000, result_cents: 77000, dividends_cents: 1200, dividends_12m_cents: 900, day_cents: 3000 });
    const [stock, fixed] = portfolio!.holdings;
    expect(stock).toEqual({
      id: INVESTMENT,
      account_id: ACCOUNT,
      account_name: "XP",
      class: "stock",
      name: "Petrobras",
      symbol: "PETR4",
      product: null,
      terms: null,
      quantity: 100,
      average_price: 30.5,
      price: 38.2,
      previous_price: 37.9,
      price_state: "old",
      price_at: "2026-12-18T20:00:00Z",
      cost_cents: 305000,
      value_cents: 382000,
      result_cents: 77000,
      day_cents: 3000,
      day_ratio: 0.0079,
      sector: "Petróleo",
      realized_cents: 0,
      dividends_cents: 1200,
      closed: false,
      valued_on: null,
      moves: [
        { id: MOVE, kind: "sell", date: "2026-11-02", quantity: 10, amount_cents: 38000, closes: false, cost_out_cents: 30500, other_account: "Nubank", gain_cents: 7500 },
        { id: OTHER, kind: "buy", date: "2026-01-02", quantity: 110, amount_cents: 335500, closes: false, cost_out_cents: null, other_account: null, gain_cents: null },
      ],
    });
    expect(fixed).toMatchObject({ class: "fixed", product: "cdb", terms: { index: "cdi", rate: 1.1, maturity: "2028-01-10" }, price_state: "none", valued_on: "2026-12-01", day_cents: null });
  });

  it("is null until there is an account or an investment, and refreshes after the page is sent", async () => {
    mocks.apiFetch.mockResolvedValue({ ...portfolioPayload, accounts: [], holdings: [] });
    expect(await loadPortfolio({ wait: false })).toBeNull();
    expect(mocks.afterTasks).toHaveLength(0);

    mocks.apiFetch.mockResolvedValue(portfolioPayload);
    await loadPortfolio({ wait: false });
    expect(mocks.afterTasks).toHaveLength(1);
    mocks.apiFetch.mockClear();
    await mocks.afterTasks[0]!();
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments?refresh=true");
  });

  it("never fails the page because the refresh failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.apiFetch.mockResolvedValueOnce(portfolioPayload).mockRejectedValueOnce(new Error("down"));
    await loadPortfolio({ wait: false });
    await expect(mocks.afterTasks[0]!()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("waits for new prices when asked", async () => {
    mocks.apiFetch.mockResolvedValue(portfolioPayload);
    const portfolio = await loadPortfolio({ wait: true });
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments?refresh=true");
    expect(portfolio?.holdings).toHaveLength(2);
  });

  it("shows the stored prices when the refresh is slow or fails", async () => {
    vi.useFakeTimers();
    try {
      mocks.apiFetch.mockImplementation((path: string) => (path.includes("refresh") ? new Promise(() => {}) : Promise.resolve(portfolioPayload)));
      const pending = loadPortfolio({ wait: true });
      await vi.advanceTimersByTimeAsync(2600);
      expect((await pending)?.holdings).toHaveLength(2);
      expect(mocks.apiFetch).toHaveBeenLastCalledWith("/investments");
    } finally {
      vi.useRealTimers();
    }
    mocks.apiFetch.mockImplementation((path: string) => (path.includes("refresh") ? Promise.reject(new Error("down")) : Promise.resolve(portfolioPayload)));
    expect((await loadPortfolio({ wait: true }))?.holdings).toHaveLength(2);
  });
});

describe("readEvolution", () => {
  it("maps the series and asks for the range", async () => {
    mocks.apiFetch.mockResolvedValue({
      points: [
        { at: "2026-12-01", valueCents: 100000, costCents: 90000, flowCents: 90000 },
        { at: "2026-12-20", valueCents: 110000, costCents: 90000, flowCents: 90000 },
      ],
      changeCents: 10000,
      changeRatio: 0.11,
      partial: true,
      since: "2026-12-01",
      returns: [0, 0.11],
      benchmarks: { cdi: [0, 0.004], ibovespa: [null, null] },
    });
    expect(await readEvolution("1m")).toEqual({
      points: [
        { at: "2026-12-01", value_cents: 100000, cost_cents: 90000, flow_cents: 90000 },
        { at: "2026-12-20", value_cents: 110000, cost_cents: 90000, flow_cents: 90000 },
      ],
      change_cents: 10000,
      change_ratio: 0.11,
      partial: true,
      since: "2026-12-01",
      returns: [0, 0.11],
      benchmarks: { cdi: [0, 0.004], ibovespa: [null, null] },
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments/evolution?range=1m");
  });

  it("is null while nothing is invested (204)", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await readEvolution("max")).toBeNull();
  });
});

describe("investment actions", () => {
  it("replaces the accounts that hold investments", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    expect(await saveInvestmentAccountsAction([ACCOUNT, ACCOUNT, OTHER])).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments/accounts", { method: "PUT", json: { accountIds: [ACCOUNT, OTHER] } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("shows the API's message when the accounts are refused", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(400, "Dados inválidos", "Esta conta é da sua reserva. Escolha outra para os investimentos."));
    expect(await saveInvestmentAccountsAction([ACCOUNT])).toEqual({ ok: false, error: "Esta conta é da sua reserva. Escolha outra para os investimentos." });
  });

  it("opens an account for investments and answers its id", async () => {
    mocks.apiFetch.mockResolvedValue({ id: ACCOUNT, name: "Rico", institution: null, color: null, balanceCents: 0, includeInTotal: false, archived: false });
    expect(await createInvestmentAccountAction({ name: "Rico", institution: null, color: "#aabbcc" })).toEqual({ ok: true, data: ACCOUNT });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments/accounts", { method: "POST", json: { name: "Rico", institution: undefined, color: "#aabbcc" } });
  });

  it("adds a quoted investment with its first buy", async () => {
    mocks.apiFetch.mockResolvedValue({ id: INVESTMENT });
    const result = await createInvestmentAction(
      { account_id: ACCOUNT, class: "stock", name: " Petrobras ", symbol: "PETR4", product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } },
      { kind: "buy", date: "2026-12-01", quantity: 100, amount_cents: 305000, side: { type: "account", id: OTHER } },
    );
    expect(result).toEqual({ ok: true, data: INVESTMENT });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments", {
      method: "POST",
      json: {
        accountId: ACCOUNT,
        assetClass: "STOCK",
        name: "Petrobras",
        symbol: "PETR4",
        product: null,
        terms: undefined,
        first: { kind: "BUY", date: "2026-12-01", quantity: 100, amountCents: 305000, closes: undefined, side: { type: "ACCOUNT", accountId: OTHER } },
      },
    });
  });

  it("adds a fixed income investment with its terms and the money invested before", async () => {
    mocks.apiFetch.mockResolvedValue({ id: INVESTMENT });
    await createInvestmentAction(
      { account_id: ACCOUNT, class: "fixed", name: "CDB Banco X", symbol: "IGNORED", product: "cdb", terms: { index: "cdi", rate: 1.1, maturity: "2028-01-10" } },
      { kind: "buy", date: "2026-01-02", quantity: null, amount_cents: 100000, side: { type: "before" } },
    );
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments", {
      method: "POST",
      json: {
        accountId: ACCOUNT,
        assetClass: "FIXED",
        name: "CDB Banco X",
        symbol: null,
        product: "CDB",
        terms: { index: "CDI", rate: 1.1, maturity: "2028-01-10" },
        first: { kind: "BUY", date: "2026-01-02", quantity: null, amountCents: 100000, closes: undefined, side: { type: "BEFORE" } },
      },
    });
  });

  it("changes name, kind and yield", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await updateInvestmentAction(INVESTMENT, { name: " CDB 2 ", product: "lci", terms: { index: "prefixed", rate: 0.12, maturity: null } })).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/investments/${INVESTMENT}`, {
      method: "PATCH",
      json: { name: "CDB 2", product: "LCI", terms: { index: "PREFIXED", rate: 0.12, maturity: null } },
    });
    await updateInvestmentAction(INVESTMENT, { name: "Petrobras", product: null, terms: null });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/investments/${INVESTMENT}`, { method: "PATCH", json: { name: "Petrobras", product: null, terms: undefined } });
  });

  it("registers a sell that takes everything that is left, and a value by hand", async () => {
    mocks.apiFetch.mockResolvedValue({ id: MOVE });
    expect(await addInvestmentMoveAction(INVESTMENT, { kind: "sell", date: "2026-12-10", quantity: 5, amount_cents: 20000, closes: true, side: { type: "here" } })).toEqual({ ok: true, data: MOVE });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/investments/${INVESTMENT}/moves`, {
      method: "POST",
      json: { kind: "SELL", date: "2026-12-10", quantity: 5, amountCents: 20000, closes: true, side: { type: "HERE" } },
    });
    await addInvestmentMoveAction(OTHER, { kind: "value", date: "2026-12-10", quantity: null, amount_cents: 105000, side: { type: "here" } });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/investments/${OTHER}/moves`, {
      method: "POST",
      json: { kind: "VALUE", date: "2026-12-10", quantity: null, amountCents: 105000, closes: undefined, side: { type: "HERE" } },
    });
  });

  it("shows the API's message when a move does not add up", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(400, "Dados inválidos", "A quantidade é maior do que a que você tinha nessa data."));
    expect(await addInvestmentMoveAction(INVESTMENT, { kind: "sell", date: "2026-12-10", quantity: 500, amount_cents: 1, side: { type: "here" } })).toEqual({
      ok: false,
      error: "A quantidade é maior do que a que você tinha nessa data.",
    });
  });

  it("deletes a move and an investment", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await deleteInvestmentMoveAction(MOVE)).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/investments/moves/${MOVE}`, { method: "DELETE" });
    expect(await deleteInvestmentAction(INVESTMENT)).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith(`/investments/${INVESTMENT}`, { method: "DELETE" });
  });

  it("refuses a move that cannot be undone alone with the API's text", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(409, "Conflito", "Exclua antes o resgate de 02/11/2026, que veio depois."));
    expect(await deleteInvestmentMoveAction(MOVE)).toEqual({ ok: false, error: "Exclua antes o resgate de 02/11/2026, que veio depois." });
  });

  it("hides server failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(500, "Internal Server Error"));
    expect(await deleteInvestmentAction(INVESTMENT)).toEqual({ ok: false, error: "Não foi possível salvar. Tente de novo." });
    log.mockRestore();
  });
});
