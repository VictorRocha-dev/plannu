import { brDate, type IsoDate } from "../dates";
import { isQuoted, roundQuantity, type AssetClass, type FixedProduct, type FixedTerms, type MoveKind } from "../investments";
import { type ImportSource, type ParsedFile } from "./b3";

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

/** Quantities closer than this are equal. */
const EPS = 1e-6;
const QUANTITY = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });
const qty = (n: number) => QUANTITY.format(n);

const SELL_SUGGESTION = "Envie a Movimentação desde a primeira compra (a B3 tem dados desde 2019) ou registre a compra antiga em Novo investimento antes de importar.";

const RANK: Record<PlannedKind | MoveKind, number> = { buy: 0, adjust: 1, sell: 2, dividend: 3, value: 4 };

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
