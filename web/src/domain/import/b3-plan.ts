import { addDays, brDate, type IsoDate } from "../dates";
import { isQuoted, roundQuantity, type AssetClass, type FixedProduct, type FixedTerms, type MoveKind } from "../investments";
import { classify, guessAsset, normalize, rowKeys, sourceOfKey, tickerOf, type ImportSource, type ListedAsset, type ParsedFile, type RawRow } from "./b3";

// From the rows of the files to what the import proposes: one asset per paper, with the moves Plannu can take, the duplicates
// and the rows it cannot take, each with a reason. Pure: the server gives what the database already has.
//
// Movimentação and Negociação, when both come:
// A settled trade shows twice: as "Transferência - Liquidação" in the Movimentação, on the day it settled, and in the
// Negociação, on the day it was traded, with its price. The Negociação wins. A Liquidação is dropped when the trades of the
// same paper, side and institution (PETR4F counts as PETR4) add up to its quantity on one day up to 7 days before it.
// A Liquidação with no such trades stays (a period the Negociação does not cover). Across imports the same rule holds:
// a trade is a duplicate of a stored Liquidação, and the other way round, when the quantities meet inside that window.

type PlannedKind = "buy" | "sell" | "dividend" | "adjust";

export type PlannedMove = {
  key: string;
  kind: PlannedKind;
  /** "Compra", "Dividendo", "JCP", "Desdobramento"… */
  label: string;
  date: IsoDate;
  /** As in the file. Adjusts: signed, + in, - out. Null when the file has none (renda fixa). */
  quantity: number | null;
  /** In reais. */
  price: number | null;
  /** 0 on adjusts. */
  amount_cents: number;
  source: ImportSource;
  file: number;
  line: number;
  /** A vencimento takes everything that is left. */
  ends: boolean;
  /** Why it is probably already in Plannu; null when it is new. */
  duplicate: string | null;
};

/** A row that does not become a move, with the reason. */
export type PlannedNote = { file: number; line: number; date: IsoDate; label: string; text: string; /** Worth a warning. */ warn: boolean };

export type ExistingMove = { kind: MoveKind; date: IsoDate; quantity: number | null; amount_cents: number; import_key: string | null };
export type ExistingInvestment = { id: string; class: AssetClass; symbol: string | null; name: string; moves: ExistingMove[] };

export type PlannedAsset = {
  key: string;
  class: AssetClass;
  symbol: string | null;
  name: string;
  product: FixedProduct | null;
  terms: FixedTerms | null;
  /** Something to check after the import (a kind guessed by the code, a rate to inform). */
  note: string | null;
  /** Already in the chosen account. */
  investment_id: string | null;
  /** Oldest first. */
  existing: ExistingMove[];
  /** Oldest first. */
  moves: PlannedMove[];
  notes: PlannedNote[];
  /** Rows left out of the first selection, and why. */
  blocked: Record<string, string>;
  /** What the Posição file says is held; null without one. */
  b3_quantity: number | null;
};

type PlannedFile = { name: string; layout: ParsedFile["layout"]; rows: number; skipped: number };

export type ImportPlan = {
  files: PlannedFile[];
  assets: PlannedAsset[];
  /** Rows that belong to no asset: products Plannu does not know, options, subscription rights. */
  others: PlannedNote[];
  warnings: string[];
  /** Keys selected at first: everything new that adds up. */
  selected: string[];
};

export type PlanContext = {
  /** The stored market list, by code. */
  list: ReadonlyMap<string, ListedAsset>;
  /** Investments of the chosen account. */
  existing: ExistingInvestment[];
  /** Keys of the rows found already imported. */
  imported: ReadonlySet<string>;
};

/** Quantities closer than this are equal. */
const EPS = 1e-6;
/** Days between a trade and its settlement, at most. */
const SETTLEMENT_DAYS = 7;
/** Days between the two sides of a transfer between institutions. */
const TRANSFER_DAYS = 5;

const QUANTITY = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });
const qty = (n: number) => QUANTITY.format(n);
const same = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < EPS);
const LIQUIDATION = "transferencia - liquidacao";

type Item = { row: RawRow; key: string; file: number };

const SELL_SUGGESTION = "Envie a Movimentação desde a primeira compra (a B3 tem dados desde 2019) ou registre a compra antiga em Novo investimento antes de importar.";

/** Drops the Liquidações that the trades of the Negociação already cover. Returns how many. */
function dropSettled(items: Item[]): { kept: Item[]; replaced: number } {
  const trades = items.filter((i) => i.row.source === "trade");
  if (!trades.length) return { kept: items, replaced: 0 };
  type Group = { ticker: string; direction: string; institution: string; date: IsoDate; quantity: number; used: boolean };
  const groups = new Map<string, Group>();
  for (const { row } of trades) {
    const ticker = tickerOf(row.product);
    if (!ticker || classify(row).kind === "ignored") continue;
    const id = [ticker, row.direction, normalize(row.institution), row.date].join("|");
    const g = groups.get(id) ?? { ticker, direction: row.direction, institution: normalize(row.institution), date: row.date, quantity: 0, used: false };
    g.quantity += row.quantity ?? 0;
    groups.set(id, g);
  }
  const all = [...groups.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  let replaced = 0;
  const kept = items.filter(({ row }) => {
    if (row.source !== "movement" || normalize(row.type) !== LIQUIDATION) return true;
    const ticker = tickerOf(row.product);
    const institution = normalize(row.institution);
    const from = addDays(row.date, -SETTLEMENT_DAYS);
    const match = all.find(
      (g) => !g.used && g.ticker === ticker && g.direction === row.direction && (!g.institution || !institution || g.institution === institution) && g.date <= row.date && g.date >= from && same(g.quantity, row.quantity),
    );
    if (!match) return true;
    match.used = true;
    replaced++;
    return false;
  });
  return { kept, replaced };
}

/** Pairs the two sides of a transfer between institutions; what has no pair is told. */
function transferNotes(items: Item[]): Map<string, PlannedNote> {
  const notes = new Map<string, PlannedNote>();
  const transfers = items.filter((i) => classify(i.row).kind === "transfer");
  const paired = new Set<string>();
  for (const a of transfers) {
    if (paired.has(a.key) || a.row.direction !== "in") continue;
    const b = transfers.find(
      (t) => !paired.has(t.key) && t.row.direction === "out" && normalize(t.row.product) === normalize(a.row.product) && same(t.row.quantity, a.row.quantity) && Math.abs(Date.parse(t.row.date) - Date.parse(a.row.date)) <= TRANSFER_DAYS * 86_400_000,
    );
    if (!b) continue;
    paired.add(a.key).add(b.key);
  }
  for (const t of transfers) {
    const { row } = t;
    const what = `${qty(row.quantity ?? 0)} ${tickerOf(row.product) ?? row.product}`;
    const base = { file: t.file, line: row.line, date: row.date, label: "Transferência" };
    if (paired.has(t.key)) notes.set(t.key, { ...base, text: "Transferência entre instituições: a quantidade e o custo continuam os mesmos.", warn: false });
    else if (row.direction === "in")
      notes.set(t.key, { ...base, text: `Chegaram ${what} de outra instituição em ${brDate(row.date)}, sem o custo da compra. Registre a compra em Novo investimento com o preço médio da instituição de origem.`, warn: true });
    else notes.set(t.key, { ...base, text: `Saíram ${what} para outra instituição em ${brDate(row.date)}. Nada foi registrado; se a outra instituição não está no arquivo, registre a venda à mão.`, warn: true });
  }
  return notes;
}

const NOTE_TEXT: Partial<Record<ReturnType<typeof classify>["kind"], string>> = {
  rights: "Direitos de subscrição não entram na carteira. Se você subscreveu, as novas cotas aparecem em outra linha.",
  update: "Atualização não importada: a B3 usa esse tipo para ajustes da custódia. Confira a quantidade depois.",
  ignored: "Tipo de movimentação não importado.",
};

/** The money of a row: its value, or quantity times price. */
const amountOf = (row: RawRow) => row.total_cents ?? (row.quantity !== null && row.price !== null ? Math.round(row.quantity * row.price * 100) : null);

function sumByDate(moves: { date: IsoDate; quantity: number | null }[]) {
  const out = new Map<IsoDate, number>();
  for (const m of moves) out.set(m.date, (out.get(m.date) ?? 0) + (m.quantity ?? 0));
  return out;
}

/** Why a new move is probably already in Plannu. */
function duplicateOf(move: PlannedMove, asset: PlannedAsset, imported: ReadonlySet<string>, newTrades: Map<string, number>): string | null {
  if (imported.has(move.key)) return "Já importado antes.";
  if (move.kind === "adjust") return null;
  if (asset.existing.some((e) => e.kind === move.kind && e.date === move.date && same(e.quantity, move.quantity) && e.amount_cents === move.amount_cents)) return "Igual a um movimento que já está no Plannu.";
  if (move.kind !== "buy" && move.kind !== "sell") return null;
  const stored = (source: ImportSource) => asset.existing.filter((e) => e.kind === move.kind && sourceOfKey(e.import_key) === source);
  if (move.source === "trade") {
    // The trades of the day, together, against a stored Liquidação up to 7 days later.
    const total = newTrades.get(`${move.kind}|${move.date}`) ?? move.quantity ?? 0;
    const until = addDays(move.date, SETTLEMENT_DAYS);
    if (stored("movement").some((e) => e.date >= move.date && e.date <= until && same(e.quantity, total))) return "Já importado pela Movimentação.";
  } else if (move.source === "movement" && move.quantity !== null) {
    const from = addDays(move.date, -SETTLEMENT_DAYS);
    for (const [date, total] of sumByDate(stored("trade"))) if (date >= from && date <= move.date && same(total, move.quantity)) return "Já importado pela Negociação.";
  }
  return null;
}

/** What the files propose, before anything is saved. */
export function buildPlan(files: ParsedFile[], ctx: PlanContext): ImportPlan {
  const warnings: string[] = [];
  let items: Item[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  files.forEach((f, file) => {
    if (f.layout === "position") return;
    const keys = rowKeys(f.rows);
    f.rows.forEach((row, i) => {
      if (seen.has(keys[i])) {
        repeated++;
        return;
      }
      seen.add(keys[i]);
      items.push({ row, key: keys[i], file });
    });
  });
  const settled = dropSettled(items);
  items = settled.kept;
  const transfers = transferNotes(items);

  const assets = new Map<string, PlannedAsset>();
  const others: PlannedNote[] = [];
  const institutions = new Set(items.map((i) => i.row.institution.trim()).filter(Boolean));

  const assetFor = (product: string): PlannedAsset | null => {
    const guess = guessAsset(product, ctx.list);
    if (!guess) return null;
    let asset = assets.get(guess.key);
    if (!asset) {
      const held = ctx.existing.find((e) => (guess.symbol ? e.symbol === guess.symbol : e.class === "fixed" && normalize(e.name) === normalize(guess.name)));
      asset = {
        key: guess.key,
        class: held?.class ?? guess.class,
        symbol: guess.symbol,
        name: held?.name ?? guess.name,
        product: guess.product,
        terms: guess.terms,
        note: held ? null : guess.note,
        investment_id: held?.id ?? null,
        existing: held?.moves ?? [],
        moves: [],
        notes: [],
        blocked: {},
        b3_quantity: null,
      };
      assets.set(guess.key, asset);
    }
    return asset;
  };

  for (const { row, key, file } of items) {
    const { kind, label } = classify(row);
    const note = (text: string, warn: boolean): PlannedNote => ({ file, line: row.line, date: row.date, label, text, warn });
    // Rights have a code of their own (PETR12) and never become an asset.
    if (kind === "rights") {
      others.push(note(`${row.product}: ${NOTE_TEXT.rights}`, false));
      continue;
    }
    const asset = assetFor(row.product);
    if (!asset) {
      // Options and futures have codes of their own; they are not unknown, they just do not go in.
      others.push(row.source === "trade" && kind === "ignored" ? note(`${row.product}: opções, termo e futuro não entram na carteira.`, false) : note(`Produto não reconhecido: ${row.product}.`, true));
      continue;
    }
    const quoted = isQuoted(asset.class);
    const base = { key, label, date: row.date, price: row.price, source: row.source, file, line: row.line, ends: false, duplicate: null };
    const transfer = transfers.get(key);
    if (transfer) asset.notes.push(transfer);
    else if (kind === "buy" || kind === "sell" || kind === "redemption") {
      const amount = amountOf(row);
      if (!amount) asset.notes.push(note(normalize(row.type) === LIQUIDATION ? "Linha sem valor. Envie também o arquivo de Negociação, que tem o preço." : "Linha sem valor.", true));
      else if (quoted && !row.quantity) asset.notes.push(note("Linha sem quantidade.", true));
      else asset.moves.push({ ...base, kind: kind === "buy" ? "buy" : "sell", quantity: row.quantity, amount_cents: amount, ends: label === "Vencimento" });
    } else if (kind === "income" || kind === "fraction_sale") {
      const amount = amountOf(row);
      if (!amount) asset.notes.push(note("Provento sem valor.", true));
      else asset.moves.push({ ...base, kind: "dividend", quantity: null, amount_cents: amount });
    } else if (kind === "adjust") {
      if (!quoted || !row.quantity) asset.notes.push(note("Ajuste de quantidade não importado.", true));
      else asset.moves.push({ ...base, kind: "adjust", quantity: row.direction === "in" ? row.quantity : -row.quantity, amount_cents: 0 });
    } else {
      const market = row.source === "trade";
      asset.notes.push(note(market ? "Opções, termo e futuro não entram na carteira." : (NOTE_TEXT[kind] ?? NOTE_TEXT.ignored!), kind === "ignored" && !market));
    }
  }

  // What the Posição says, to check the result.
  for (const f of files) {
    if (f.layout !== "position") continue;
    for (const p of f.positions) {
      const guess = guessAsset(p.product, ctx.list);
      const asset = guess && assets.get(guess.key);
      if (asset) asset.b3_quantity = roundQuantity((asset.b3_quantity ?? 0) + p.quantity);
    }
  }

  const selected: string[] = [];
  for (const asset of assets.values()) {
    asset.moves.sort(byDate);
    const newTrades = sumByDate(asset.moves.filter((m) => m.source === "trade").map((m) => ({ ...m, date: `${m.kind}|${m.date}` })));
    for (const m of asset.moves) m.duplicate = duplicateOf(m, asset, ctx.imported, newTrades);
    // A split after trades already imported was applied then: their quantities were saved restated.
    for (const m of asset.moves) {
      if (m.kind !== "adjust" || m.duplicate) continue;
      const before = asset.moves.filter((t) => (t.kind === "buy" || t.kind === "sell") && t.date <= m.date);
      if (before.length && before.every((t) => t.duplicate === "Já importado antes.")) m.duplicate = "Já considerado na importação anterior.";
    }
    const chosen = firstSelection(asset);
    selected.push(...chosen);
  }

  if (!items.length && files.some((f) => f.layout === "position")) warnings.push("A Posição serve só para conferir. Envie também a Movimentação para importar.");
  if (institutions.size > 1) warnings.push(`Os arquivos têm mais de uma instituição (${[...institutions].join(", ")}). Tudo vai para a conta escolhida; para separar, filtre por instituição no site da B3.`);
  if (settled.replaced) warnings.push(`${settled.replaced === 1 ? "1 liquidação da Movimentação foi trocada" : `${settled.replaced} liquidações da Movimentação foram trocadas`} pelas negociações, que têm a data e o preço de cada compra. Nada conta duas vezes.`);
  if (repeated) warnings.push(`${repeated === 1 ? "1 linha aparece" : `${repeated} linhas aparecem`} em mais de um arquivo e ${repeated === 1 ? "entra" : "entram"} uma vez só.`);

  // Assets with something to bring first, then the ones that only have notes.
  const list = [...assets.values()]
    .filter((a) => a.moves.length || a.notes.length)
    .sort((a, b) => Number(!a.moves.length) - Number(!b.moves.length) || (a.symbol ?? a.name).localeCompare(b.symbol ?? b.name, "pt-BR"));
  return {
    files: files.map((f) => ({ name: f.name, layout: f.layout, rows: f.rows.length + f.positions.length, skipped: f.skipped })),
    assets: list,
    others,
    warnings,
    selected,
  };
}

const RANK: Record<PlannedKind | MoveKind, number> = { buy: 0, adjust: 1, sell: 2, dividend: 3, value: 4 };
const byDate = (a: PlannedMove, b: PlannedMove) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : RANK[a.kind] - RANK[b.kind] || a.file - b.file || a.line - b.line);

/** Everything new, less what cannot go in; each row left out keeps its reason in `blocked`. */
function firstSelection(asset: PlannedAsset): string[] {
  const chosen = new Set(asset.moves.filter((m) => !m.duplicate).map((m) => m.key));
  for (let round = 0; round <= asset.moves.length; round++) {
    const { problems } = assetOutcome(asset, chosen);
    const keys = Object.keys(problems);
    if (!keys.length) break;
    for (const key of keys) {
      chosen.delete(key);
      asset.blocked[key] ??= problems[key];
    }
  }
  return [...chosen];
}

export type AssetOutcome = {
  /** What is held after the import, counting what was already there. */
  quantity: number;
  cost_cents: number;
  /** Per unit, in reais; null for renda fixa or nothing held. */
  average_price: number | null;
  /** Proventos of the selected rows. */
  dividends_cents: number;
  /** Selected moves that will be saved (adjusts change quantities and are not saved). */
  count: number;
  /** Selected rows in the order they are saved, with the quantity to save (after splits) and whether a sell takes everything. */
  order: { key: string; quantity: number | null; closes: boolean }[];
  /** Factor of each split or bonus applied. */
  factors: Record<string, number>;
  /** Selected rows that cannot go in, and why. */
  problems: Record<string, string>;
};

/**
 * The result of an asset with the rows chosen, in the order they will be saved. Splits and bonuses have no move of their own:
 * the quantities of the rows before them are multiplied, so the cost stays and the quantity matches the B3. That is only
 * possible when every move before them comes from this import.
 */
export function assetOutcome(asset: PlannedAsset, selected: ReadonlySet<string>): AssetOutcome {
  const quoted = isQuoted(asset.class);
  const chosen = asset.moves.filter((m) => selected.has(m.key));
  const problems: Record<string, string> = {};
  const factors: Record<string, number> = {};
  const empty = { quantity: 0, cost_cents: 0, average_price: null, dividends_cents: 0, count: 0, order: [], factors, problems };
  if (asset.investment_id === null && chosen.length && !chosen.some((m) => m.kind === "buy")) {
    for (const m of chosen) problems[m.key] = `Sem compra de ${asset.symbol ?? asset.name} no arquivo: o Plannu precisa de uma compra para criar o investimento.`;
    return empty;
  }
  const lastExistingSell = asset.existing.reduce<IsoDate | null>((last, e) => (e.kind === "sell" && (!last || e.date > last) ? e.date : last), null);
  const firstExistingTrade = asset.existing.reduce<IsoDate | null>((first, e) => ((e.kind === "buy" || e.kind === "sell") && (!first || e.date < first) ? e.date : first), null);

  type Event = { at: IsoDate; existing: ExistingMove | null; move: PlannedMove | null; rank: number };
  const events: Event[] = [
    ...asset.existing.map((e) => ({ at: e.date, existing: e, move: null, rank: -1 })),
    ...chosen.map((m) => ({ at: m.date, existing: null, move: m, rank: RANK[m.kind] })),
  ].sort((a, b) => (a.at !== b.at ? (a.at < b.at ? -1 : 1) : a.rank - b.rank || (a.move && b.move ? a.move.file - b.move.file || a.move.line - b.move.line : 0)));

  let held = 0;
  let cost = 0;
  let dividends = 0;
  const quantities = new Map<string, number | null>();
  const closes = new Map<string, boolean>();
  const accepted: PlannedMove[] = [];
  const name = asset.symbol ?? asset.name;

  for (const { existing: e, move: m } of events) {
    if (e) {
      if (e.kind === "buy") {
        held = roundQuantity(held + (e.quantity ?? 0));
        cost += e.amount_cents;
      } else if (e.kind === "sell") {
        const share = held > 0 && e.quantity ? Math.min(1, e.quantity / held) : 1;
        held = roundQuantity(Math.max(0, held - (e.quantity ?? held)));
        cost = share >= 1 ? 0 : Math.round(cost * (1 - share));
      }
      continue;
    }
    if (!m) continue;
    if ((m.kind === "buy" || m.kind === "sell") && lastExistingSell && m.date < lastExistingSell) {
      problems[m.key] = `Já existe uma venda de ${name} em ${brDate(lastExistingSell)} no Plannu. Compras e vendas anteriores a ela não entram.`;
      continue;
    }
    if (m.kind === "buy") {
      held = roundQuantity(held + (m.quantity ?? 0));
      cost += m.amount_cents;
      quantities.set(m.key, quoted ? m.quantity : null);
      accepted.push(m);
    } else if (m.kind === "adjust") {
      const delta = m.quantity ?? 0;
      if (firstExistingTrade && firstExistingTrade <= m.date) problems[m.key] = `Há compras de ${name} registradas no Plannu antes de ${brDate(m.date)}. Ajuste essa quantidade à mão.`;
      else if (held <= 0 || held + delta <= 0) problems[m.key] = `Não havia ${name} antes de ${brDate(m.date)} para ajustar.`;
      else {
        const factor = (held + delta) / held;
        for (const a of accepted) {
          const q = quantities.get(a.key);
          if (q != null) quantities.set(a.key, roundQuantity(q * factor));
        }
        held = roundQuantity(held + delta);
        factors[m.key] = factor;
      }
    } else if (m.kind === "sell") {
      if (quoted) {
        const q = m.quantity ?? 0;
        if (held <= EPS || q > held + EPS) {
          problems[m.key] = `Venda de ${qty(q)} ${name} em ${brDate(m.date)} sem compra anterior${held > EPS ? ` suficiente (havia ${qty(held)})` : ""} no arquivo. ${SELL_SUGGESTION}`;
          continue;
        }
        const all = Math.abs(held - q) < EPS;
        cost = all ? 0 : Math.round(cost * (1 - q / held));
        held = all ? 0 : roundQuantity(held - q);
        quantities.set(m.key, q);
        closes.set(m.key, all);
      } else {
        if (cost <= 0) {
          problems[m.key] = `Resgate de ${name} em ${brDate(m.date)} sem aplicação anterior no arquivo. ${SELL_SUGGESTION}`;
          continue;
        }
        const all = m.ends || (m.quantity !== null && held > 0 ? m.quantity >= held - EPS : m.amount_cents >= cost);
        const share = all ? 1 : m.quantity !== null && held > 0 ? m.quantity / held : Math.min(1, m.amount_cents / cost);
        cost = all ? 0 : Math.round(cost * (1 - share));
        held = all ? 0 : roundQuantity(Math.max(0, held - (m.quantity ?? 0)));
        quantities.set(m.key, null);
        closes.set(m.key, all);
      }
      accepted.push(m);
    } else {
      dividends += m.amount_cents;
      quantities.set(m.key, null);
    }
  }

  const order = chosen.filter((m) => m.kind !== "adjust" && !problems[m.key]).map((m) => ({ key: m.key, quantity: quantities.get(m.key) ?? null, closes: closes.get(m.key) ?? false }));
  return {
    quantity: quoted ? held : 0,
    cost_cents: cost,
    average_price: quoted && held > EPS ? cost / 100 / held : null,
    dividends_cents: dividends,
    count: order.length,
    order,
    factors,
    problems,
  };
}

/** Warnings of an asset, for the preview: notes worth one and the rows left out at first. */
export function assetWarnings(asset: PlannedAsset): string[] {
  return [...new Set([...asset.notes.filter((n) => n.warn).map((n) => n.text), ...Object.values(asset.blocked)])];
}
