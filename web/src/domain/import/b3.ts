import type { IsoDate } from "../dates";
import type { AssetClass, FixedProduct, FixedTerms } from "../investments";

// Files of the B3 "Área do Investidor" (Movimentação, Negociação, Posição) and a plain CSV, read into rows. Pure functions:
// a sheet comes in as a grid of cells, already read from the .xlsx or the .csv; nothing here touches files or the database.

export type Cell = string | number | boolean | Date | null;
export type Grid = Cell[][];

/** Where a row came from. Each source gets its own prefix in the import key. */
export type ImportSource = "movement" | "trade" | "csv";
export type FileLayout = ImportSource | "position";

/** One line of a file, as written there. What it means is decided by `classify`. */
export type RawRow = {
  source: ImportSource;
  /** Line of the sheet, from 1, for the messages. */
  line: number;
  date: IsoDate;
  /** "Transferência - Liquidação", "Compra", "Dividendo"… as written. */
  type: string;
  /** Credito / Compra = in, Debito / Venda = out. */
  direction: "in" | "out";
  /** "PETR4 - PETROLEO BRASILEIRO S/A", "Tesouro Selic 2029", or the bare code of a trade. */
  product: string;
  institution: string;
  /** Trades only: "Mercado à Vista", "Mercado Fracionário"… */
  market: string;
  quantity: number | null;
  /** In reais. */
  price: number | null;
  total_cents: number | null;
};

/** A line of the Posição file: how much the B3 says is held. */
type PositionRow = { line: number; product: string; institution: string; quantity: number };

export type ParsedFile = { name: string; layout: FileLayout; rows: RawRow[]; positions: PositionRow[]; /** Lines with no valid date or values. */ skipped: number };

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export const MAX_FILES = 10;

/** Thrown when a file or what came from the browser does not have the expected shape. The message is for the person. */
export class ImportFormatError extends Error {}

// ---------------------------------------------------------------------------------------------------------------------
// Cells

/** Lowercase, without accents and with single spaces: how headers and types are compared. */
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function cellText(cell: Cell | undefined): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
  return String(cell).trim();
}

/**
 * A number from a cell: numbers as they are; text in Brazilian ("1.234,56") or plain ("1234.56") writing, with or without "R$".
 * "-" and empty cells are null. Signs are dropped: the direction comes from another column.
 */
export function cellNumber(cell: Cell | undefined): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.abs(cell) : null;
  const text = cellText(cell).replace(/R\$|\s/g, "").replace(/^[-+]/, "");
  if (!text || text === "-") return null;
  let plain: string;
  if (text.includes(",")) plain = text.replace(/\./g, "").replace(",", ".");
  else if ((text.match(/\./g) ?? []).length > 1) plain = text.replace(/\./g, "");
  else plain = text;
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const n = Number(plain);
  return Number.isFinite(n) ? n : null;
}

/** A real day between 1995 and 2100. */
const isIsoDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date && date >= "1995-01-01" && date < "2100-01-01";

/** Days since 1899-12-30, as Excel counts them. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** "15/03/2024", "2024-03-15", a date cell or an Excel day number. Null when it is not a day. */
export function cellDate(cell: Cell | undefined): IsoDate | null {
  let iso: string | null = null;
  if (cell instanceof Date) iso = Number.isNaN(cell.getTime()) ? null : cell.toISOString().slice(0, 10);
  else if (typeof cell === "number") iso = cell > 20000 && cell < 80000 ? new Date(EXCEL_EPOCH + Math.floor(cell) * 86_400_000).toISOString().slice(0, 10) : null;
  else {
    const text = cellText(cell);
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    const plain = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (br) iso = `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
    else if (plain) iso = `${plain[1]}-${plain[2]}-${plain[3]}`;
  }
  return iso && isIsoDate(iso) ? iso : null;
}

const cents = (reais: number | null) => (reais === null ? null : Math.round(reais * 100));

// ---------------------------------------------------------------------------------------------------------------------
// Layouts

type Columns = Record<string, number>;

/** Each layout and the headers that identify it, normalized. The first that fits a sheet wins, so the order matters. */
const LAYOUTS: { layout: FileLayout; required: Record<string, string[]>; optional?: Record<string, string[]> }[] = [
  {
    layout: "movement",
    required: {
      direction: ["entrada/saida"],
      date: ["data"],
      type: ["movimentacao"],
      product: ["produto"],
      institution: ["instituicao"],
      quantity: ["quantidade"],
      price: ["preco unitario"],
      total: ["valor da operacao"],
    },
  },
  {
    layout: "trade",
    required: {
      date: ["data do negocio"],
      type: ["tipo de movimentacao"],
      market: ["mercado"],
      institution: ["instituicao"],
      code: ["codigo de negociacao"],
      quantity: ["quantidade"],
      price: ["preco"],
      total: ["valor"],
    },
  },
  {
    layout: "csv",
    required: {
      date: ["data", "date"],
      code: ["ticker", "ativo", "codigo", "papel", "symbol"],
      type: ["tipo", "type", "operacao"],
      quantity: ["quantidade", "qtd", "quantity"],
      price: ["preco", "preco unitario", "price"],
      total: ["total", "valor", "valor total", "amount"],
    },
  },
  {
    layout: "position",
    required: { product: ["produto"], institution: ["instituicao"], quantity: ["quantidade"] },
    optional: { code: ["codigo de negociacao"] },
  },
];

/** How many lines from the top may come before the headers (titles, blank lines). */
const HEADER_SEARCH = 15;

function findLayout(grid: Grid): { layout: FileLayout; header: number; columns: Columns } | null {
  for (let i = 0; i < Math.min(grid.length, HEADER_SEARCH); i++) {
    const names = (grid[i] ?? []).map((c) => normalize(cellText(c)));
    for (const { layout, required, optional } of LAYOUTS) {
      const columns: Columns = {};
      const ok = Object.entries(required).every(([field, aliases]) => {
        const at = names.findIndex((n) => aliases.includes(n));
        if (at >= 0) columns[field] = at;
        return at >= 0;
      });
      if (!ok) continue;
      for (const [field, aliases] of Object.entries(optional ?? {})) {
        const at = names.findIndex((n) => aliases.includes(n));
        if (at >= 0) columns[field] = at;
      }
      return { layout, header: i, columns };
    }
  }
  return null;
}

const isBlank = (row: Cell[] | undefined) => !row || row.every((c) => cellText(c) === "");

const CSV_TYPES: Record<string, { type: string; direction: "in" | "out" }> = {
  compra: { type: "Compra", direction: "in" },
  venda: { type: "Venda", direction: "out" },
  dividendo: { type: "Dividendo", direction: "in" },
  dividendos: { type: "Dividendo", direction: "in" },
  jcp: { type: "Juros Sobre Capital Próprio", direction: "in" },
  "juros sobre capital proprio": { type: "Juros Sobre Capital Próprio", direction: "in" },
  rendimento: { type: "Rendimento", direction: "in" },
  rendimentos: { type: "Rendimento", direction: "in" },
};

const directionOf = (text: string): "in" | "out" | null => {
  const n = normalize(text);
  return n.startsWith("credito") || n === "entrada" ? "in" : n.startsWith("debito") || n === "saida" ? "out" : null;
};

/** Reads one sheet into rows. Null when the sheet is none of the known layouts. */
export function parseSheet(grid: Grid): Omit<ParsedFile, "name"> | null {
  const found = findLayout(grid);
  if (!found) return null;
  const { layout, header, columns: c } = found;
  const rows: RawRow[] = [];
  const positions: PositionRow[] = [];
  let skipped = 0;
  const at = (row: Cell[], field: string) => (c[field] === undefined ? null : row[c[field]]);

  for (let i = header + 1; i < grid.length; i++) {
    const row = grid[i];
    if (isBlank(row)) continue;
    const line = i + 1;
    if (layout === "position") {
      const quantity = cellNumber(at(row, "quantity"));
      const code = cellText(at(row, "code"));
      const product = code && code !== "-" ? code : cellText(at(row, "product"));
      if (quantity === null || !product) {
        skipped++;
        continue;
      }
      positions.push({ line, product, institution: cellText(at(row, "institution")), quantity });
      continue;
    }
    const date = cellDate(at(row, "date"));
    let type = cellText(at(row, "type"));
    let direction: "in" | "out" | null;
    if (layout === "movement") direction = directionOf(cellText(at(row, "direction")));
    else if (layout === "trade") direction = normalize(type) === "compra" ? "in" : normalize(type) === "venda" ? "out" : null;
    else {
      const known = CSV_TYPES[normalize(type)];
      direction = known?.direction ?? null;
      type = known?.type ?? type;
    }
    const product = cellText(at(row, layout === "movement" ? "product" : "code"));
    if (!date || !direction || !type || !product) {
      skipped++;
      continue;
    }
    rows.push({
      source: layout,
      line,
      date,
      type,
      direction,
      product,
      institution: cellText(at(row, "institution")),
      market: cellText(at(row, "market")),
      quantity: cellNumber(at(row, "quantity")),
      price: cellNumber(at(row, "price")),
      total_cents: cents(cellNumber(at(row, "total"))),
    });
  }
  return { layout, rows, positions, skipped };
}

/**
 * Every sheet of a file that has a known layout, joined. The Posição of the B3 comes as one sheet per kind
 * (Ações, FIIs, Tesouro…), all with the same columns. Null when no sheet is known.
 */
export function parseWorkbook(name: string, sheets: Grid[]): ParsedFile | null {
  let result: ParsedFile | null = null;
  for (const grid of sheets) {
    const sheet = parseSheet(grid);
    if (!sheet) continue;
    if (!result) result = { name, ...sheet };
    else if (result.layout === sheet.layout) {
      result.rows.push(...sheet.rows);
      result.positions.push(...sheet.positions);
      result.skipped += sheet.skipped;
    }
  }
  return result;
}

/** Splits a CSV text into cells: "," or ";" (the one in the header), quotes with "" inside them. */
export function csvGrid(text: string): Grid {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.search(/\r?\n|$/));
  const separator = (firstLine.match(/;/g) ?? []).length >= (firstLine.match(/,/g) ?? []).length && firstLine.includes(";") ? ";" : firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const grid: Grid = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === separator) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      grid.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    grid.push(row);
  }
  return grid;
}

// ---------------------------------------------------------------------------------------------------------------------
// Meaning of a row

type RowKind =
  | "buy"
  | "sell"
  | "income"
  /** Quantity in or out with no money: bonificação, desdobro, grupamento, fração. */
  | "adjust"
  /** Money for a fraction sold in auction, with no quantity. */
  | "fraction_sale"
  | "transfer"
  | "rights"
  | "update"
  /** Resgate or vencimento of Tesouro and renda fixa: money out. */
  | "redemption"
  | "ignored";

export type Classified = { kind: RowKind; label: string };

const MOVEMENT_KINDS: Record<string, Classified | ((direction: "in" | "out") => Classified)> = {
  "transferencia - liquidacao": (d) => (d === "in" ? { kind: "buy", label: "Compra" } : { kind: "sell", label: "Venda" }),
  compra: { kind: "buy", label: "Compra" },
  venda: { kind: "sell", label: "Venda" },
  rendimento: { kind: "income", label: "Rendimento" },
  dividendo: { kind: "income", label: "Dividendo" },
  "juros sobre capital proprio": { kind: "income", label: "JCP" },
  juros: { kind: "income", label: "Juros" },
  "bonificacao em ativos": { kind: "adjust", label: "Bonificação" },
  desdobro: { kind: "adjust", label: "Desdobramento" },
  grupamento: { kind: "adjust", label: "Grupamento" },
  "fracao em ativos": { kind: "adjust", label: "Fração" },
  "leilao de fracao": { kind: "fraction_sale", label: "Leilão de fração" },
  atualizacao: { kind: "update", label: "Atualização" },
  transferencia: { kind: "transfer", label: "Transferência" },
  resgate: { kind: "redemption", label: "Resgate" },
  "resgate antecipado": { kind: "redemption", label: "Resgate" },
  vencimento: { kind: "redemption", label: "Vencimento" },
};

/** Trades on these markets are papers held; options, futures and forward contracts are not. */
const SPOT_MARKETS = ["mercado a vista", "mercado fracionario", "a vista", "fracionario"];

/** What a row means for the portfolio. */
export function classify(row: Pick<RawRow, "source" | "type" | "direction" | "market">): Classified {
  const type = normalize(row.type);
  if (row.source === "trade") {
    if (!SPOT_MARKETS.includes(normalize(row.market))) return { kind: "ignored", label: `${row.type} (${row.market || "outro mercado"})` };
    return row.direction === "in" ? { kind: "buy", label: "Compra" } : { kind: "sell", label: "Venda" };
  }
  if (type.startsWith("direito de subscricao") || type.startsWith("direitos de subscricao") || type.startsWith("cessao de direitos")) return { kind: "rights", label: row.type };
  const known = MOVEMENT_KINDS[type];
  const found = typeof known === "function" ? known(row.direction) : known;
  if (!found) return { kind: "ignored", label: row.type };
  // Money that comes back out of a provento is a correction the person should look at, not a provento.
  if ((found.kind === "income" || found.kind === "fraction_sale") && row.direction === "out") return { kind: "ignored", label: row.type };
  return found;
}

/** The fractional market adds an F to the code (PETR4F); it is the same paper. */
const baseTicker = (code: string) => (/^[A-Z]{4}\d{1,2}F$/.test(code) ? code.slice(0, -1) : code);

/** The paper of a product: "PETR4 - PETROLEO BRASILEIRO S/A" → PETR4. Null for Tesouro, CDB and anything without a code. */
export function tickerOf(product: string): string | null {
  const m = /^\s*([A-Z]{4}\d{1,2}F?)\s*(?:-|$)/.exec(product.toUpperCase());
  return m ? baseTicker(m[1]) : null;
}

/** "PETROLEO BRASILEIRO S/A" from "PETR4 - PETROLEO BRASILEIRO S/A"; the product itself when there is no code. */
function productName(product: string): string {
  const at = product.indexOf(" - ");
  return (tickerOf(product) && at >= 0 ? product.slice(at + 3) : product).trim().slice(0, 120);
}

export type AssetGuess = {
  /** Groups the rows of one asset: the code, or the product of renda fixa. */
  key: string;
  class: AssetClass;
  symbol: string | null;
  name: string;
  product: FixedProduct | null;
  terms: FixedTerms | null;
  /** From the market list, or a sure guess (Tesouro, BDR). */
  sure: boolean;
  /** Something the person should check after the import. */
  note: string | null;
};

export type ListedAsset = { class: AssetClass; name: string };

const FIXED_PREFIXES: [prefix: string, product: FixedProduct][] = [
  ["tesouro", "treasury"],
  ["cdb", "cdb"],
  ["lci", "lci"],
  ["lca", "lca"],
  ["deb", "debenture"],
  ["debenture", "debenture"],
  ["cri", "other"],
  ["cra", "other"],
  ["lc", "other"],
  ["lf", "other"],
];

const FII_WORDS = /\bFII\b|IMOBILI|FDO INV IMOB|FUNDO DE INVESTIMENTO IMOB/;
const ETF_WORDS = /\bETF\b|ISHARES|FUNDO DE INDICE|FUNDO DE ÍNDICE|\bINDICE\b|ÍNDICE/;

function treasuryTerms(name: string): { terms: FixedTerms; note: string | null } {
  const n = normalize(name);
  if (n.includes("selic")) return { terms: { index: "selic", rate: 1, maturity: null }, note: null };
  if (n.includes("prefixado")) return { terms: { index: "prefixed", rate: 0, maturity: null }, note: "Informe a taxa e o vencimento em Editar." };
  return { terms: { index: "ipca", rate: 0, maturity: null }, note: "Informe a taxa acima do IPCA e o vencimento em Editar." };
}

/**
 * The kind of asset of a product. The stored market list decides when it knows the code; otherwise, by the code and the name:
 * 34, 35, 32, 33 and 39 are BDRs; 11 is a FII, an ETF or a unit of shares (by the words of the name); the rest are shares.
 * Tesouro, CDB, LCI and LCA are renda fixa. Null when nothing fits.
 */
export function guessAsset(product: string, list: ReadonlyMap<string, ListedAsset>): AssetGuess | null {
  const symbol = tickerOf(product);
  if (symbol) {
    const listed = list.get(symbol);
    // Some BDRs come in the list with the code as the name; the file has the real one.
    const name = (listed?.name && listed.name.toUpperCase() !== symbol ? listed.name : productName(product)) || symbol;
    if (listed) return { key: symbol, class: listed.class, symbol, name, product: null, terms: null, sure: true, note: null };
    const upper = product.toUpperCase();
    const ending = Number(/(\d{1,2})$/.exec(symbol)?.[1]);
    const guessed: AssetClass = [32, 33, 34, 35, 39].includes(ending) ? "bdr" : ending === 11 ? (FII_WORDS.test(upper) ? "fii" : ETF_WORDS.test(upper) ? "etf" : "stock") : "stock";
    const sure = guessed === "bdr" || (ending >= 3 && ending <= 8);
    return { key: symbol, class: guessed, symbol, name, product: null, terms: null, sure, note: sure ? null : "Tipo deduzido pelo código. Confira." };
  }
  const name = product.trim().slice(0, 120);
  const n = normalize(name);
  const fixed = FIXED_PREFIXES.find(([prefix]) => n === prefix || n.startsWith(`${prefix} `) || n.startsWith(`${prefix}-`));
  if (!fixed) return null;
  const [, fixedProduct] = fixed;
  const { terms, note } = fixedProduct === "treasury" ? treasuryTerms(name) : { terms: { index: "cdi" as const, rate: 1, maturity: null }, note: "Rendimento considerado 100% do CDI. Confira em Editar." };
  return { key: `fixed:${n}`, class: "fixed", symbol: null, name, product: fixedProduct, terms, sure: fixedProduct === "treasury", note };
}

// ---------------------------------------------------------------------------------------------------------------------
// Import keys

/** cyrb53: a fast 53-bit string hash. Two seeds give 106 bits, enough to tell any two lines apart. */
function cyrb53(text: string, seed: number) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const PREFIX: Record<ImportSource, string> = { movement: "b3m", trade: "b3t", csv: "csv" };

/** The source of a stored key; null for keys of other imports. */
export function sourceOfKey(key: string | null): ImportSource | null {
  const prefix = key?.split(":")[0];
  return (Object.keys(PREFIX) as ImportSource[]).find((s) => PREFIX[s] === prefix) ?? null;
}

/**
 * Key of each row: a hash of the row normalized, plus how many equal rows came before it in the same file. Two equal trades
 * on the same day stay two; the same file imported twice, or two files of overlapping periods, give the same keys.
 */
export function rowKeys(rows: RawRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const text = [r.source, r.date, normalize(r.type), r.direction, normalize(r.product), normalize(r.institution), normalize(r.market), r.quantity ?? "", r.price ?? "", r.total_cents ?? ""].join("|");
    const n = seen.get(text) ?? 0;
    seen.set(text, n + 1);
    return `${PREFIX[r.source]}:${cyrb53(`${text}#${n}`, 1)}${cyrb53(`${text}#${n}`, 2)}`;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// What travels from the browser to the server

/** Texts that repeat (product, institution, type) go once in `texts`; rows point to them. */
export type WireFile = {
  name: string;
  layout: FileLayout;
  texts: string[];
  /** [line, date, type, direction (0 in, 1 out), product, institution, market, quantity, price, total_cents]; texts by index. */
  rows: [number, string, number, 0 | 1, number, number, number, number | null, number | null, number | null][];
  /** [line, product, institution, quantity]. */
  positions: [number, number, number, number][];
  skipped: number;
};

/** A compact copy of a parsed file, small enough for a server action. */
export function encodeFile(file: ParsedFile): WireFile {
  const texts: string[] = [];
  const index = new Map<string, number>();
  const t = (text: string) => {
    let i = index.get(text);
    if (i === undefined) {
      i = texts.push(text) - 1;
      index.set(text, i);
    }
    return i;
  };
  return {
    name: file.name,
    layout: file.layout,
    texts,
    rows: file.rows.map((r) => [r.line, r.date, t(r.type), r.direction === "in" ? 0 : 1, t(r.product), t(r.institution), t(r.market), r.quantity, r.price, r.total_cents]),
    positions: file.positions.map((p) => [p.line, t(p.product), t(p.institution), p.quantity]),
    skipped: file.skipped,
  };
}

const LAYOUT_NAMES: FileLayout[] = ["movement", "trade", "csv", "position"];
const MAX_TEXT = 300;
const MAX_QUANTITY = 1e12;
const MAX_PRICE = 1e9;
const MAX_CENTS = 1e15;

const fail = (message = "Arquivo inválido. Envie de novo."): never => {
  throw new ImportFormatError(message);
};
const isLine = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0 && (n as number) <= 10_000_000;
const optionalNumber = (n: unknown, max: number) => (n === null ? null : typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max ? n : fail());

/** Checks everything that came from the browser and rebuilds the files. Throws ImportFormatError. */
export function decodeFiles(input: unknown, today: IsoDate): ParsedFile[] {
  if (!Array.isArray(input) || !input.length) fail("Escolha pelo menos um arquivo.");
  const list = input as unknown[];
  if (list.length > MAX_FILES) fail(`Envie até ${MAX_FILES} arquivos por vez.`);
  let total = 0;
  return list.map((raw) => {
    const f = raw as Partial<WireFile> | null;
    if (!f || typeof f !== "object" || typeof f.name !== "string" || !LAYOUT_NAMES.includes(f.layout as FileLayout)) fail();
    if (!Array.isArray(f!.texts) || !Array.isArray(f!.rows) || !Array.isArray(f!.positions) || !Number.isSafeInteger(f!.skipped)) fail();
    const texts = f!.texts as unknown[];
    if (texts.length > MAX_ROWS * 4 || texts.some((s) => typeof s !== "string" || s.length > MAX_TEXT)) fail();
    const text = (i: unknown) => (Number.isSafeInteger(i) && (i as number) >= 0 && (i as number) < texts.length ? (texts[i as number] as string) : fail());
    total += f!.rows!.length + f!.positions!.length;
    if (total > MAX_ROWS) fail(`São mais de ${MAX_ROWS.toLocaleString("pt-BR")} linhas. Baixe um período menor.`);
    const layout = f!.layout as FileLayout;
    const source: ImportSource = layout === "position" ? "movement" : layout;
    const rows = (f!.rows as unknown[]).map((r): RawRow => {
      if (!Array.isArray(r) || r.length !== 10) fail();
      const [line, date, type, direction, product, institution, market, quantity, price, total_cents] = r as unknown[];
      if (!isLine(line) || typeof date !== "string" || !isIsoDate(date) || date > today) fail("Há uma data inválida ou no futuro no arquivo.");
      if (direction !== 0 && direction !== 1) fail();
      const cents = optionalNumber(total_cents, MAX_CENTS);
      if (cents !== null && !Number.isSafeInteger(cents)) fail();
      return {
        source,
        line: line as number,
        date: date as string,
        type: text(type),
        direction: direction === 0 ? "in" : "out",
        product: text(product),
        institution: text(institution),
        market: text(market),
        quantity: optionalNumber(quantity, MAX_QUANTITY),
        price: optionalNumber(price, MAX_PRICE),
        total_cents: cents,
      };
    });
    const positions = (f!.positions as unknown[]).map((p): PositionRow => {
      if (!Array.isArray(p) || p.length !== 4) fail();
      const [line, product, institution, quantity] = p as unknown[];
      if (!isLine(line)) fail();
      return { line: line as number, product: text(product), institution: text(institution), quantity: optionalNumber(quantity, MAX_QUANTITY) ?? fail() };
    });
    if (layout !== "position" && positions.length) fail();
    if (layout === "position" && rows.length) fail();
    return { name: (f!.name as string).slice(0, 200), layout, rows, positions, skipped: f!.skipped as number };
  });
}
