// CSV statements: delimiter detection, quoted fields, pt-BR and ISO dates, "1.234,56" and "-12.50" amounts. The person maps
// the columns (date, description, and one amount column or debit and credit columns). Pure, no I/O.

import { isBalanceLine, type StatementLine } from "./statement";
import { decodeBytes, foldText, guessDateFormat, parseAmountCents, parseDateText, type DateFormat, type TextEncoding } from "./statement-text";

export type CsvDelimiter = ";" | "," | "\t";

export type CsvMapping = {
  delimiter: CsvDelimiter;
  /** Lines before the first one of the table (bank title, period, account number). */
  skip: number;
  /** The first line of the table holds the column names. */
  header: boolean;
  date: number;
  description: number;
  /** One signed amount column, or a debit and a credit column. */
  amount_mode: "single" | "split";
  amount: number | null;
  debit: number | null;
  credit: number | null;
  date_format: DateFormat;
  decimal: "comma" | "dot";
  /** Cards that list purchases as positive amounts. */
  invert: boolean;
};

const DELIMITERS: CsvDelimiter[] = [";", ",", "\t"];

/** Splits CSV text into rows of fields: quotes, doubled quotes inside them, line breaks inside quotes, CRLF. */
export function splitCsv(text: string, delimiter: CsvDelimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else quoted = false;
      } else value += ch;
      continue;
    }
    if (ch === '"' && value.trim() === "") {
      quoted = true;
      value = "";
    } else if (ch === delimiter) {
      row.push(value.trim());
      value = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(value.trim());
      rows.push(row);
      row = [];
      value = "";
    } else value += ch;
  }
  if (value !== "" || row.length) {
    row.push(value.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ""));
}

/** The delimiter that splits the first lines into the most stable number of columns (more than one). */
export function detectDelimiter(text: string): CsvDelimiter {
  const sample = text.slice(0, 20000);
  let best: { delimiter: CsvDelimiter; score: number } = { delimiter: ";", score: -1 };
  for (const delimiter of DELIMITERS) {
    const rows = splitCsv(sample, delimiter).slice(0, 30);
    const counts = rows.map((r) => r.length).filter((n) => n > 1);
    if (!counts.length) continue;
    const mode = modeOf(counts);
    const score = counts.filter((n) => n === mode).length * 10 + mode;
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

function modeOf(values: number[]): number {
  const freq = new Map<number, number>();
  for (const v of values) freq.set(v, (freq.get(v) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

export type CsvFile = { text: string; encoding: TextEncoding; delimiter: CsvDelimiter; rows: string[][] };

export function readCsv(bytes: Uint8Array, delimiter?: CsvDelimiter): CsvFile {
  const { text, encoding } = decodeBytes(bytes);
  const chosen = delimiter ?? detectDelimiter(text);
  return { text, encoding, delimiter: chosen, rows: splitCsv(text, chosen) };
}

/** Column names (folded: lowercase, no accents or punctuation), in order of preference. */
const HEADER_NAMES = {
  date: [/^(data|date|dt)\b/],
  description: [/^descri/, /^(title|titulo|estabelecimento|memo|nome|detalhe)/, /historico|lancamento|descri/],
  amount: [/^(valor|amount|quantia|montante|vlr)\b/],
  debit: [/debito|saida|debit/],
  credit: [/credito|entrada|credit/],
};
const NOT_MONEY = /saldo|balance/;

/** A first guess of the mapping, from the column names when there are some and from the values otherwise. */
export function guessMapping(rows: string[][], delimiter: CsvDelimiter): CsvMapping {
  const width = rows.length ? modeOf(rows.slice(0, 50).map((r) => r.length)) : 0;
  const skip = Math.max(0, rows.findIndex((r) => r.length === width));
  const first = rows[skip] ?? [];
  const header = !first.some((cell) => parseDateText(cell, "dmy") || parseDateText(cell, "ymd"));
  const data = rows.slice(skip + (header ? 1 : 0), skip + (header ? 1 : 0) + 30);
  const column = (i: number) => data.map((r) => r[i] ?? "");
  const names = header ? first.map((c) => foldText(c)) : [];
  const byName = (patterns: RegExp[], taken: number[]) => {
    for (const pattern of patterns) {
      const found = names.findIndex((n, i) => !taken.includes(i) && pattern.test(n) && !NOT_MONEY.test(n));
      if (found >= 0) return found;
    }
    return -1;
  };
  const indexes = Array.from({ length: width }, (_, i) => i);

  let date = names.length ? byName(HEADER_NAMES.date, []) : -1;
  if (date < 0) date = indexes.find((i) => guessDateFormat(column(i)) !== null) ?? 0;
  const numeric = (i: number) => i !== date && column(i).some((v) => v.trim()) && column(i).every((v) => !v.trim() || parseAmountCents(v) !== null);

  let amount = names.length ? byName(HEADER_NAMES.amount, [date]) : -1;
  let debit = names.length ? byName(HEADER_NAMES.debit, [date, amount]) : -1;
  let credit = names.length ? byName(HEADER_NAMES.credit, [date, amount, debit]) : -1;
  const split = amount < 0 && debit >= 0 && credit >= 0;
  if (!split) {
    debit = -1;
    credit = -1;
    if (amount < 0) amount = [...indexes].reverse().find((i) => numeric(i) && !(names[i] && NOT_MONEY.test(names[i]))) ?? -1;
  }
  let description = names.length ? byName(HEADER_NAMES.description, [date, amount, debit, credit]) : -1;
  if (description < 0) {
    const avg = (i: number) => column(i).reduce((s, v) => s + v.length, 0);
    description = indexes.filter((i) => ![date, amount, debit, credit].includes(i) && !numeric(i)).sort((a, b) => avg(b) - avg(a))[0] ?? Math.min(1, width - 1);
  }
  const money = split ? [...column(debit), ...column(credit)] : amount >= 0 ? column(amount) : [];
  const decimal = money.some((v) => /,\d{1,2}\s*[DC-]?\s*$/i.test(v.trim())) ? "comma" : money.some((v) => /\.\d{1,2}\s*[DC-]?\s*$/i.test(v.trim())) ? "dot" : "comma";

  return {
    delimiter,
    skip,
    header,
    date,
    description,
    amount_mode: split ? "split" : "single",
    amount: split ? null : amount >= 0 ? amount : null,
    debit: split ? debit : null,
    credit: split ? credit : null,
    date_format: guessDateFormat(column(date)) ?? "dmy",
    decimal,
    invert: false,
  };
}

/** The column names to show in the mapping step: the header's, or "Coluna 1", "Coluna 2"… */
export function columnNames(rows: string[][], mapping: Pick<CsvMapping, "skip" | "header">): string[] {
  const width = Math.max(0, ...rows.slice(mapping.skip, mapping.skip + 50).map((r) => r.length));
  const head = mapping.header ? (rows[mapping.skip] ?? []) : [];
  return Array.from({ length: width }, (_, i) => (head[i]?.trim() ? head[i].trim() : `Coluna ${i + 1}`));
}

/** Problems that make a mapping unusable for a table of `width` columns; null when it is fine. */
export function mappingProblem(m: CsvMapping, width: number): string | null {
  const inRange = (v: number | null) => v !== null && Number.isInteger(v) && v >= 0 && v < width;
  if (!DELIMITERS.includes(m.delimiter)) return "Separador inválido.";
  if (!Number.isInteger(m.skip) || m.skip < 0 || m.skip > 100) return "Linhas a ignorar inválidas.";
  if (!inRange(m.date)) return "Escolha a coluna da data.";
  if (!inRange(m.description)) return "Escolha a coluna da descrição.";
  if (m.amount_mode === "single" && !inRange(m.amount)) return "Escolha a coluna do valor.";
  if (m.amount_mode === "split" && (!inRange(m.debit) || !inRange(m.credit))) return "Escolha as colunas de débito e de crédito.";
  if (m.amount_mode !== "single" && m.amount_mode !== "split") return "Escolha como o valor aparece.";
  if (m.date_format !== "dmy" && m.date_format !== "ymd") return "Formato de data inválido.";
  if (m.decimal !== "comma" && m.decimal !== "dot") return "Separador decimal inválido.";
  return null;
}

export type CsvResult = { lines: StatementLine[]; skipped: number; invalid: { line: number; reason: string }[] };

/** Rows of the table as statement lines. Empty and balance lines are skipped; unreadable ones are reported. */
export function applyMapping(rows: string[][], m: CsvMapping): CsvResult {
  const lines: StatementLine[] = [];
  const invalid: CsvResult["invalid"] = [];
  let skipped = 0;
  const from = m.skip + (m.header ? 1 : 0);
  rows.slice(from).forEach((r, i) => {
    const line = from + i + 1;
    const dateText = r[m.date] ?? "";
    const description = (r[m.description] ?? "").trim();
    let amount: number | null;
    if (m.amount_mode === "split") {
      const debit = (r[m.debit!] ?? "").trim();
      const credit = (r[m.credit!] ?? "").trim();
      const d = debit ? parseAmountCents(debit, m.decimal) : 0;
      const c = credit ? parseAmountCents(credit, m.decimal) : 0;
      amount = d === null || c === null ? null : Math.abs(c) - Math.abs(d);
      if (!debit && !credit) amount = 0;
    } else {
      const text = (r[m.amount!] ?? "").trim();
      amount = text ? parseAmountCents(text, m.decimal) : 0;
    }
    if (!dateText.trim() && !amount) {
      skipped++;
      return;
    }
    const date = parseDateText(dateText, m.date_format);
    if (!date) {
      // A total or footer line has no date: left out without a warning when it has no description either.
      if (!dateText.trim() || /total/i.test(description + dateText)) skipped++;
      else invalid.push({ line, reason: "Data não reconhecida" });
      return;
    }
    if (amount === null) {
      invalid.push({ line, reason: "Valor não reconhecido" });
      return;
    }
    if (isBalanceLine(description, amount)) {
      skipped++;
      return;
    }
    lines.push({ line, date, description: description || "Sem descrição", amount_cents: m.invert ? -amount : amount, fitid: null });
  });
  return { lines, skipped, invalid };
}
