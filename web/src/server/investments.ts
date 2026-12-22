import { addDays, brDate, todayIso, type IsoDate } from "@/domain/dates";
import {
  ASSET_CLASSES,
  FIXED_PRODUCTS,
  INDEX_KINDS,
  isQuoted,
  isSymbol,
  PositionFailure,
  positionOf,
  roundQuantity,
  type AssetClass,
  type FixedProduct,
  type FixedTerms,
  type IndexKind,
  type Move,
  type MoveKind,
  type Rates,
} from "@/domain/investments";
import { quoteKey, quotesOf, readRates, refreshRates, storedB3, type QuotedAsset, type Stored } from "./market/store";
import type { MarketAsset, MarketDataProvider, Quote, QuotedClass, RateSeries } from "./market/types";
import { createTransaction, InputError, saveAccount } from "./mutations";
import type { SeriesHolding } from "@/domain/portfolio";
import type { Q } from "./sql";

// Investments, as plain functions over a query helper (testable in memory).
// An investment account holds what was put in: a buy brings money by transfer and a sell takes it out, with the gain posted as a
// balance adjustment, so the month's income and expenses never move. What each investment is worth today lives only here.

type InvestmentAccount = { id: number; name: string; institution: string | null; color: string | null; balance_cents: number; include_in_total: number; archived: number };
export type NewInvestmentAccount = { name: string; institution: string | null; color: string | null };

export type InvestmentInput = {
  account_id: number;
  class: AssetClass;
  name: string;
  /** Quoted classes only. */
  symbol: string | null;
  /** Renda fixa only. */
  product: FixedProduct | null;
  terms: FixedTerms | null;
};

/**
 * The other side of the money. "account": a transfer with that account. "here": it stays in the investment account, so no transfer.
 * "before": invested before Plannu, so the account grows by what it cost (buys only).
 */
export type MoneySide = { type: "account"; id: number } | { type: "here" } | { type: "before" };

export type InvestmentMoveInput = {
  kind: MoveKind;
  date: IsoDate;
  /** Quoted classes, on buys and sells. */
  quantity: number | null;
  /** Total, positive. */
  amount_cents: number;
  /** Sell everything that is left. */
  closes?: boolean;
  /** Not used by `value`. */
  side: MoneySide;
};

export type InvestmentMove = Move & {
  id: number;
  /** Account on the other side of the money. */
  other_account: string | null;
  /** Sells only. */
  gain_cents: number | null;
};

/** "live": a recent price. "old": the last one known. "none": never had one, so it is shown by its cost. */
type PriceState = "live" | "old" | "none";

export type Holding = {
  id: number;
  account_id: number | null;
  account_name: string | null;
  class: AssetClass;
  name: string;
  symbol: string | null;
  product: FixedProduct | null;
  terms: FixedTerms | null;
  quantity: number;
  /** In reais, per share or coin; null for the classes followed by value. */
  average_price: number | null;
  price: number | null;
  /** Close of the day before, in reais. */
  previous_price: number | null;
  price_state: PriceState;
  /** ISO date and time of the price. */
  price_at: string | null;
  cost_cents: number;
  value_cents: number;
  /** value - cost, before taxes. */
  result_cents: number;
  /** Since the day before; null when the class has no daily price. */
  day_cents: number | null;
  /** Change of the price since the day before, as a fraction. */
  day_ratio: number | null;
  /** Kind of business, from the market list; null when unknown. */
  sector: string | null;
  realized_cents: number;
  dividends_cents: number;
  closed: boolean;
  /** Day of the last value informed by hand. */
  valued_on: IsoDate | null;
  /** Newest first. */
  moves: InvestmentMove[];
};

export type Portfolio = {
  accounts: InvestmentAccount[];
  /** Open ones by value, then the closed ones. */
  holdings: Holding[];
  value_cents: number;
  cost_cents: number;
  result_cents: number;
  dividends_cents: number;
  /** Received in the last 12 months. */
  dividends_12m_cents: number;
  /** Null when no holding has a daily price. */
  day_cents: number | null;
};

type InvestmentRow = {
  id: number;
  account_id: number | null;
  account_name: string | null;
  class: AssetClass;
  name: string;
  symbol: string | null;
  product: FixedProduct | null;
  index_kind: IndexKind | null;
  rate: number | null;
  maturity: IsoDate | null;
};
type MoveRow = { id: number; investment_id: number; kind: MoveKind; date: IsoDate; quantity: number | null; amount_cents: number; closes: number; cost_out_cents: number | null };

const termsOf = (r: InvestmentRow): FixedTerms | null => (r.index_kind ? { index: r.index_kind, rate: r.rate ?? 0, maturity: r.maturity } : null);
const toMove = (m: MoveRow): Move => ({ kind: m.kind, date: m.date, quantity: m.quantity, amount_cents: m.amount_cents, closes: m.closes === 1, cost_out_cents: m.cost_out_cents });

/** Every investment with its moves, as the series of the portfolio takes them. */
export async function seriesHoldings(q: Q): Promise<(SeriesHolding & { asset: QuotedAsset | null; first: IsoDate | null })[]> {
  const moves = await readMoves(q);
  return (await readInvestments(q)).map((i) => {
    const own = moves.filter((m) => m.investment_id === i.id);
    return { key: String(i.id), class: i.class, terms: termsOf(i), moves: own.map(toMove), asset: asQuoted(i)[0] ?? null, first: own[0]?.date ?? null };
  });
}

const readInvestments = (q: Q) =>
  q.all<InvestmentRow>("SELECT i.id, i.account_id, a.name AS account_name, i.class, i.name, i.symbol, i.product, i.index_kind, i.rate, i.maturity FROM investments i LEFT JOIN accounts a ON a.id = i.account_id ORDER BY i.id");

/** In the order they count: on the same day, in the order they were typed. */
const readMoves = (q: Q) => q.all<MoveRow>("SELECT id, investment_id, kind, date, quantity, amount_cents, closes, cost_out_cents FROM investment_moves ORDER BY date, id");

const readAccounts = (q: Q) =>
  q.all<InvestmentAccount>(
    `SELECT a.id, a.name, a.institution, a.color, a.include_in_total, a.archived,
       coalesce((SELECT sum(CASE WHEN t.type = 'transfer' AND t.account_id = a.id THEN -t.amount_cents ELSE t.amount_cents END)
                 FROM transactions t WHERE (t.account_id = a.id OR t.to_account_id = a.id) AND t.paid = 1), 0) AS balance_cents
     FROM investment_accounts i JOIN accounts a ON a.id = i.account_id ORDER BY a.position, a.name`,
  );

const asQuoted = (i: InvestmentRow): QuotedAsset[] => (isQuoted(i.class) && i.symbol ? [{ class: i.class as QuotedClass, symbol: i.symbol }] : []);

/** Asks the providers for what is missing or old. It never throws because of them. */
export async function refreshMarket(q: Q, provider: MarketDataProvider, today: IsoDate = todayIso()) {
  const investments = await readInvestments(q);
  const moves = await readMoves(q);
  const needed: Partial<Record<RateSeries, IsoDate>> = {};
  for (const i of investments) {
    const first = moves.find((m) => m.investment_id === i.id)?.date;
    if (!first || !i.index_kind || i.index_kind === "prefixed") continue;
    const before = needed[i.index_kind];
    needed[i.index_kind] = before && before < first ? before : first;
  }
  await Promise.all([refreshRates(q, provider, needed, today), quotesOf(q, provider, investments.flatMap(asQuoted), true)]);
}

/** Null until there is an account or an investment. It only reads what is stored: call `refreshMarket` before for new prices. */
export async function readPortfolio(q: Q, provider: MarketDataProvider, today: IsoDate = todayIso()): Promise<Portfolio | null> {
  const accounts = await readAccounts(q);
  const investments = await readInvestments(q);
  if (!accounts.length && !investments.length) return null;
  const moves = await readMoves(q);
  const rates = await readRates(q);
  const quotes = await quotesOf(q, provider, investments.flatMap(asQuoted), false);
  const sides = await q.all<{ move: number; name: string | null }>(
    `SELECT t.investment_move_id AS move, a.name FROM transactions t
     LEFT JOIN accounts a ON a.id = CASE WHEN t.investment_kind = 'sell' THEN t.to_account_id ELSE t.account_id END
     WHERE t.investment_move_id IS NOT NULL AND (t.type = 'transfer' OR t.investment_kind = 'dividend')`,
  );
  const others = new Map(sides.map((s) => [s.move, s.name]));
  const b3 = await storedB3(q);
  const holdings = investments.map((i) => toHolding(i, moves.filter((m) => m.investment_id === i.id), rates, quotes, others, today, b3));
  const yearAgo = addDays(today, -365);
  const open = holdings.filter((h) => !h.closed).sort((a, b) => b.value_cents - a.value_cents);
  const sum = (of: Holding[], pick: (h: Holding) => number) => of.reduce((total, h) => total + pick(h), 0);
  return {
    accounts,
    holdings: [...open, ...holdings.filter((h) => h.closed)],
    value_cents: sum(open, (h) => h.value_cents),
    cost_cents: sum(open, (h) => h.cost_cents),
    result_cents: sum(open, (h) => h.result_cents),
    dividends_cents: sum(holdings, (h) => h.dividends_cents),
    dividends_12m_cents: moves.reduce((total, m) => (m.kind === "dividend" && m.date > yearAgo && m.date <= today ? total + m.amount_cents : total), 0),
    day_cents: open.some((h) => h.day_cents !== null) ? sum(open, (h) => h.day_cents ?? 0) : null,
  };
}

const CRYPTO_SECTOR = "Criptomoedas";

function toHolding(i: InvestmentRow, rows: MoveRow[], rates: Rates, quotes: Map<string, Stored<Quote>>, others: Map<number, string | null>, today: IsoDate, b3: Map<string, MarketAsset>): Holding {
  const terms = termsOf(i);
  const position = positionOf(i.class, terms, rows.map(toMove), rates, today);
  const [asset] = asQuoted(i);
  const quote = asset && quotes.get(quoteKey(asset.class, asset.symbol));
  const value = position.value_cents ?? (quote ? Math.round(position.quantity * quote.data.price * 100) : position.cost_cents);
  return {
    id: i.id,
    account_id: i.account_id,
    account_name: i.account_name,
    class: i.class,
    name: i.name,
    symbol: i.symbol,
    product: i.product,
    terms,
    quantity: position.quantity,
    average_price: position.quantity > 0 ? position.cost_cents / 100 / position.quantity : null,
    price: quote?.data.price ?? null,
    previous_price: quote?.data.previous ?? null,
    price_state: !asset ? "live" : !quote ? "none" : quote.stale ? "old" : "live",
    price_at: quote?.data.at ?? null,
    cost_cents: position.cost_cents,
    value_cents: value,
    result_cents: value - position.cost_cents,
    // What was bought today did not exist at yesterday's close.
    day_cents: quote && quote.data.previous !== null ? Math.round(heldSince(rows, position.quantity, today) * (quote.data.price - quote.data.previous) * 100) : null,
    day_ratio: quote && quote.data.previous ? quote.data.price / quote.data.previous - 1 : null,
    sector: i.class === "crypto" ? CRYPTO_SECTOR : i.symbol ? (b3.get(i.symbol)?.sector ?? null) : null,
    realized_cents: position.realized_cents,
    dividends_cents: position.dividends_cents,
    closed: position.closed,
    valued_on: rows.findLast((m) => m.kind === "value")?.date ?? null,
    moves: rows.map((m, index) => ({ ...toMove(m), id: m.id, other_account: others.get(m.id) ?? null, gain_cents: position.gains.get(index) ?? null })).reverse(),
  };
}

/** Quantity held at the close of the day before `today`. */
const heldSince = (rows: MoveRow[], quantity: number, today: IsoDate) =>
  Math.max(0, roundQuantity(rows.reduce((q, m) => (m.date === today && m.quantity ? q + (m.kind === "sell" ? m.quantity : m.kind === "buy" ? -m.quantity : 0) : q), quantity)));

/** Replaces the accounts that hold investments. */
export async function saveInvestmentAccounts(q: Q, ids: number[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) throw new InputError("Escolha pelo menos uma conta.");
  for (const id of unique) {
    if (!(await q.get("SELECT 1 FROM accounts WHERE id = ?", [id]))) throw new InputError("Conta não encontrada.");
    // The same money would count as reserve and as investment.
    if (await q.get("SELECT 1 FROM reserve_accounts WHERE account_id = ?", [id])) throw new InputError("Esta conta é da sua reserva. Escolha outra para os investimentos.");
  }
  const used = await q.get<{ name: string }>(`SELECT a.name FROM investments i JOIN accounts a ON a.id = i.account_id WHERE i.account_id NOT IN (${unique.map(() => "?").join(", ")})`, unique);
  if (used) throw new InputError(`A conta ${used.name} tem investimentos e precisa continuar na lista.`);
  await q.run("DELETE FROM investment_accounts");
  for (const id of unique) await q.run("INSERT INTO investment_accounts (account_id) VALUES (?)", [id]);
}

/** Opens an account for investments, out of the Saldo Geral, next to the ones already there. */
export async function createInvestmentAccount(q: Q, account: NewInvestmentAccount): Promise<number> {
  const id = await saveAccount(q, { ...account, kind: "investment", include_in_total: false });
  await q.run("INSERT INTO investment_accounts (account_id) VALUES (?)", [id]);
  return id;
}

/** A date such as 2026-02-31 rolls over instead of failing. */
const isDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

function checkTerms(terms: FixedTerms) {
  if (!INDEX_KINDS.includes(terms.index)) throw new InputError("Rendimento inválido.");
  const isShare = terms.index === "cdi" || terms.index === "selic";
  if (!Number.isFinite(terms.rate) || terms.rate < 0 || terms.rate > (isShare ? 5 : 1)) throw new InputError(isShare ? "Informe um percentual entre 0% e 500%." : "Informe uma taxa entre 0% e 100% ao ano.");
  if (terms.maturity !== null && !isDate(terms.maturity)) throw new InputError("Informe um vencimento válido.");
}

type Details = Omit<InvestmentInput, "account_id">;

function checkDetails(input: Details) {
  if (!ASSET_CLASSES.includes(input.class)) throw new InputError("Tipo de investimento inválido.");
  if (!input.name.trim()) throw new InputError("Informe o nome do investimento.");
  if (isQuoted(input.class) && !(input.symbol && isSymbol(input.symbol))) throw new InputError("Escolha o investimento na busca.");
  if (input.class !== "fixed") return;
  if (!input.terms) throw new InputError("Informe quanto ele rende.");
  checkTerms(input.terms);
  if (input.product && !FIXED_PRODUCTS.includes(input.product)) throw new InputError("Tipo de renda fixa inválido.");
}

/** name, product, index_kind, rate, maturity. */
function detailColumns(input: Details) {
  const fixed = input.class === "fixed";
  const terms = fixed ? input.terms : null;
  return [input.name.trim(), fixed ? input.product : null, terms?.index ?? null, terms?.rate ?? null, terms?.maturity ?? null];
}

/** Adds an investment with its first buy. A paper already held in the same account gets one more buy instead of a second line. */
export async function createInvestment(q: Q, input: InvestmentInput, first: InvestmentMoveInput, today: IsoDate = todayIso()): Promise<number> {
  checkDetails(input);
  if (first.kind !== "buy") throw new InputError("Comece pelo valor investido.");
  if (!(await q.get("SELECT 1 FROM investment_accounts i JOIN accounts a ON a.id = i.account_id WHERE i.account_id = ? AND a.archived = 0", [input.account_id]))) throw new InputError("Escolha uma conta de investimentos.");
  if (input.class === "fixed" && input.terms?.maturity && input.terms.maturity <= first.date) throw new InputError("O vencimento precisa ser depois da data da aplicação.");
  const symbol = isQuoted(input.class) ? input.symbol : null;
  const held = symbol ? await q.get<{ id: number }>("SELECT id FROM investments WHERE account_id = ? AND class = ? AND symbol = ?", [input.account_id, input.class, symbol]) : undefined;
  const id =
    held?.id ??
    (await q.run("INSERT INTO investments (account_id, class, symbol, name, product, index_kind, rate, maturity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [input.account_id, input.class, symbol, ...detailColumns(input)])).lastInsertRowid;
  await addMove(q, id, first, today);
  return id;
}

/** Name, kind and yield. The class, the symbol and the account stay. */
export async function updateInvestment(q: Q, id: number, input: Pick<InvestmentInput, "name" | "product" | "terms">) {
  const row = await q.get<{ class: AssetClass; symbol: string | null }>("SELECT class, symbol FROM investments WHERE id = ?", [id]);
  if (!row) throw new InputError("Investimento não encontrado.");
  const next: Details = { name: input.name, product: input.product, terms: input.terms, class: row.class, symbol: row.symbol };
  checkDetails(next);
  await q.run("UPDATE investments SET name = ?, product = ?, index_kind = ?, rate = ?, maturity = ? WHERE id = ?", [...detailColumns(next), id]);
}

/** First day with rates to compare with. */
const FIRST_DATE = "1995-01-01";

export async function addMove(q: Q, investmentId: number, input: InvestmentMoveInput, today: IsoDate = todayIso()): Promise<number> {
  const investment = await q.get<Held>("SELECT class, name, symbol, account_id FROM investments WHERE id = ?", [investmentId]);
  if (!investment) throw new InputError("Investimento não encontrado.");
  if (!["buy", "sell", "dividend", "value"].includes(input.kind)) throw new InputError("Movimento inválido.");
  if (!isDate(input.date)) throw new InputError("Informe uma data válida.");
  if (input.date > today) throw new InputError("Escolha uma data até hoje.");
  if (input.date < FIRST_DATE) throw new InputError("Escolha uma data a partir de 1995.");
  if (!Number.isSafeInteger(input.amount_cents) || input.amount_cents < 0 || (input.amount_cents === 0 && input.kind !== "value")) throw new InputError("Informe o valor.");
  const quoted = isQuoted(investment.class);
  if (quoted && input.kind === "value") throw new InputError("Este investimento já acompanha o preço do mercado.");
  let quantity: number | null = null;
  if (quoted && input.kind !== "dividend") {
    quantity = roundQuantity(input.quantity ?? 0);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new InputError("Informe a quantidade.");
  }
  if (input.kind !== "value") {
    if (input.side.type === "before" && input.kind !== "buy") throw new InputError("Escolha para onde vai o dinheiro.");
    if (input.side.type === "account" && !(await q.get("SELECT 1 FROM accounts WHERE id = ?", [input.side.id]))) throw new InputError("Conta não encontrada.");
  }

  const trades = input.kind === "buy" || input.kind === "sell";
  // A sell keeps the cost it had: a trade before it would change what it took out.
  const lastSell = trades ? await q.get<{ date: IsoDate | null }>("SELECT max(date) AS date FROM investment_moves WHERE investment_id = ? AND kind = 'sell'", [investmentId]) : undefined;
  if (lastSell?.date && input.date < lastSell.date) throw new InputError(`Já existe um resgate em ${brDate(lastSell.date)}. Registre a partir dessa data.`);

  const closes = input.kind === "sell" && input.closes ? 1 : 0;
  const id = (await q.run("INSERT INTO investment_moves (investment_id, kind, date, quantity, amount_cents, closes) VALUES (?, ?, ?, ?, ?, ?)", [investmentId, input.kind, input.date, quantity, input.amount_cents, closes])).lastInsertRowid;
  const gain = trades ? await gainOf(q, investmentId, id) : null;
  if (input.kind === "sell") await q.run("UPDATE investment_moves SET cost_out_cents = ? WHERE id = ?", [input.amount_cents - gain!, id]);
  if (input.kind !== "value") await postMoney(q, id, input.kind, input, investment);
  if (gain && investment.account_id !== null) {
    const posted = await postAdjustment(q, investment.account_id, gain, input.date, describe("gain", investment));
    await q.run("UPDATE transactions SET investment_move_id = ?, investment_kind = 'gain' WHERE id = ?", [id, posted]);
  }
  return id;
}

type Held = { class: AssetClass; name: string; symbol: string | null; account_id: number | null };

const DESCRIPTIONS = { buy: "Aplicação", sell: "Resgate", dividend: "Proventos", before: "Já investido", gain: "Resultado" };
const describe = (what: keyof typeof DESCRIPTIONS, i: Pick<Held, "name" | "symbol">) => `${DESCRIPTIONS[what]}: ${i.symbol ?? i.name}`;

/** The lançamento of a move. Money that stays in the account posts nothing, except for what the investment paid. */
async function postMoney(q: Q, moveId: number, kind: "buy" | "sell" | "dividend", input: InvestmentMoveInput, investment: Held) {
  const own = investment.account_id;
  // Choosing the investment account itself is the same as leaving the money there.
  const other = input.side.type === "account" && input.side.id !== own ? input.side.id : null;
  const base = { description: describe(kind, investment), amount_cents: input.amount_cents, date: input.date, paid: true, category_id: null };
  let id: number | undefined;
  if (kind === "dividend") {
    const account = other ?? own;
    if (account !== null) [id] = await createTransaction(q, { ...base, kind: "income", origin: { type: "account", id: account } });
  } else if (own !== null && other !== null) {
    const [from, to] = kind === "buy" ? [other, own] : [own, other];
    [id] = await createTransaction(q, { ...base, kind: "transfer", origin: { type: "account", id: from }, to_account_id: to });
  } else if (own !== null && input.side.type === "before") {
    id = await postAdjustment(q, own, input.amount_cents, input.date, describe("before", investment));
  }
  if (id !== undefined) await q.run("UPDATE transactions SET investment_move_id = ?, investment_kind = ? WHERE id = ?", [moveId, kind, id]);
}

async function postAdjustment(q: Q, accountId: number, cents: number, date: IsoDate, description: string) {
  const category = await q.get<{ id: number }>("SELECT id FROM categories WHERE system_key = ?", [cents > 0 ? "adjustment_in" : "adjustment_out"]);
  const r = await q.run("INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, category_id) VALUES ('adjustment', ?, ?, ?, ?, 1, ?, ?)", [description, cents, date, date, accountId, category?.id ?? null]);
  return r.lastInsertRowid;
}

const FAILURES: Record<PositionFailure["reason"], string> = {
  nothing_held: "Nessa data não havia nada investido para resgatar.",
  more_than_held: "A quantidade é maior do que a que você tinha nessa data.",
};

/** Gain of the move just added, 0 when it is not a sell. Refuses moves that do not add up. */
async function gainOf(q: Q, investmentId: number, moveId: number): Promise<number> {
  const investment = (await readInvestments(q)).find((i) => i.id === investmentId)!;
  const rows = (await readMoves(q)).filter((m) => m.investment_id === investmentId);
  try {
    const { gains } = positionOf(investment.class, termsOf(investment), rows.map(toMove), await readRates(q), rows.at(-1)!.date);
    return gains.get(rows.findIndex((m) => m.id === moveId)) ?? 0;
  } catch (err) {
    throw err instanceof PositionFailure ? new InputError(FAILURES[err.reason]) : err;
  }
}

/** Undoes a move and its lançamentos. The only buy goes just with the investment; a trade only after the sells that came later. */
export async function deleteMove(q: Q, moveId: number) {
  const move = await q.get<{ investment_id: number; kind: MoveKind; date: IsoDate }>("SELECT investment_id, kind, date FROM investment_moves WHERE id = ?", [moveId]);
  if (!move) throw new InputError("Movimento não encontrado.");
  const { buys } = (await q.get<{ buys: number }>("SELECT count(*) AS buys FROM investment_moves WHERE investment_id = ? AND kind = 'buy'", [move.investment_id]))!;
  if (move.kind === "buy" && buys === 1) throw new InputError("Esta é a única aplicação. Para desfazer, exclua o investimento.");
  if (move.kind === "buy" || move.kind === "sell") {
    const later = await q.get<{ date: IsoDate }>(
      "SELECT date FROM investment_moves WHERE investment_id = ? AND kind = 'sell' AND id <> ? AND (date > ? OR (date = ? AND id > ?)) ORDER BY date DESC, id DESC LIMIT 1",
      [move.investment_id, moveId, move.date, move.date, moveId],
    );
    if (later) throw new InputError(`Exclua antes o resgate de ${brDate(later.date)}, que veio depois.`);
  }
  await q.run("DELETE FROM transactions WHERE investment_move_id = ?", [moveId]);
  await q.run("DELETE FROM investment_moves WHERE id = ?", [moveId]);
}

/** Removes the investment, its moves and the lançamentos they made, so the accounts go back to what they were. */
export async function deleteInvestment(q: Q, id: number) {
  await q.run("DELETE FROM transactions WHERE investment_move_id IN (SELECT id FROM investment_moves WHERE investment_id = ?)", [id]);
  await q.run("DELETE FROM investment_moves WHERE investment_id = ?", [id]);
  if ((await q.run("DELETE FROM investments WHERE id = ?", [id])).changes === 0) throw new InputError("Investimento não encontrado.");
}
