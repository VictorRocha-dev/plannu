import type { IsoDate } from "../dates";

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
