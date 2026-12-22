// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { addDays, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import { invoiceMonthFor } from "@/domain/invoice";
import { isOfx, OfxError, parseOfx } from "@/domain/import/ofx";
import { keyLines, MAX_STATEMENT_BYTES, MAX_STATEMENT_ROWS, type StatementLine, type StatementRow, type StatementSource } from "@/domain/import/statement";
import { applyMapping, mappingProblem, readCsv, type CsvMapping } from "@/domain/import/statement-csv";
import { findDuplicates, suggestCategories, type Duplicate, type ExistingTransaction } from "@/domain/import/statement-match";
import { cleanDescription, type TextEncoding } from "@/domain/import/statement-text";
import { createTransaction, InputError, setSetting, type Origin } from "../mutations";
import type { Q } from "../sql";

// Statement import (OFX and CSV) as plain functions over a query helper, so tests run them on an in-memory database.
// The file is read and checked against what the app has (preview); the rows the person keeps become lançamentos of one
// batch through the same creation path as the form (commit), and the batch can be undone.

export type PreviewRow = StatementRow & { duplicate: Duplicate | null; category_id: number | null };

export type StatementPreview = {
  source: StatementSource;
  file_name: string;
  encoding: TextEncoding;
  /** What the OFX says it is; null for CSV. */
  statement_kind: "bank" | "card" | "unknown" | null;
  warnings: string[];
  rows: PreviewRow[];
  /** Balance, empty and total lines left out. */
  skipped: number;
  /** Lines that could not be read (first 50). */
  invalid: { line: number; reason: string }[];
  /** Card only: the bill the rows go to. `suggested` null means "by the date of each purchase". */
  invoice: { suggested: YearMonth | null; months: YearMonth[] } | null;
};

export type PreviewInput = { bytes: Uint8Array; file_name: string; target: Origin; mapping?: CsvMapping | null };

const MAX_NAME = 200;

/** Whether the target exists; card targets also give their cycle. */
async function targetOf(q: Q, target: Origin) {
  if (!target || (target.type !== "account" && target.type !== "card") || !Number.isInteger(target.id) || target.id <= 0) throw new InputError("Escolha a conta ou o cartão.");
  if (target.type === "account") {
    if (!(await q.get("SELECT 1 FROM accounts WHERE id = ?", [target.id]))) throw new InputError("Conta não encontrada.");
    return { cycle: null };
  }
  const card = await q.get<{ closing_day: number; due_day: number }>("SELECT closing_day, due_day FROM cards WHERE id = ?", [target.id]);
  if (!card) throw new InputError("Cartão não encontrado.");
  return { cycle: { closingDay: card.closing_day, dueDay: card.due_day } };
}

function sourceOf(fileName: string, bytes: Uint8Array): StatementSource {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (ext === "ofx" || ext === "qfx") return "ofx";
  if (ext === "csv" || ext === "txt") return isOfx(bytes) ? "ofx" : "csv";
  if (isOfx(bytes)) return "ofx";
  throw new InputError("Use um arquivo .ofx ou .csv.");
}

/** Setting that keeps the CSV columns of one account or card. */
const presetKey = (target: Origin) => `statement_csv_mapping:${target.type === "account" ? "a" : "c"}${target.id}`;

export async function readCsvPreset(q: Q, target: Origin): Promise<CsvMapping | null> {
  const row = await q.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", [presetKey(target)]);
  if (!row) return null;
  try {
    const mapping = JSON.parse(row.value) as CsvMapping;
    return mappingProblem(mapping, 1000) ? null : mapping;
  } catch {
    return null;
  }
}

/** Lançamentos of the target near the file's dates (and every one imported with one of its keys), as seen from the target. */
async function existingFor(q: Q, target: Origin, rows: StatementRow[]): Promise<ExistingTransaction[]> {
  if (!rows.length) return [];
  const dates = rows.map((r) => r.date).sort();
  const from = addDays(dates[0], -3);
  const to = addDays(dates[dates.length - 1], 3);
  const amount =
    target.type === "account"
      ? "CASE WHEN type = 'transfer' AND account_id = ? THEN -amount_cents ELSE amount_cents END"
      : "CASE WHEN type = 'invoice_payment' THEN -amount_cents ELSE amount_cents END";
  const where = target.type === "account" ? "(account_id = ? OR to_account_id = ?)" : "card_id = ?";
  const originArgs = target.type === "account" ? [target.id, target.id, target.id] : [target.id];
  const cols = `id, date, purchase_date, description, import_key, ${amount} AS amount_cents`;
  const near = await q.all<ExistingTransaction>(`SELECT ${cols} FROM transactions WHERE ${where} AND (date BETWEEN ? AND ? OR purchase_date BETWEEN ? AND ?)`, [...originArgs, from, to, from, to]);
  const seen = new Set(near.map((t) => t.id));
  const keys = rows.map((r) => r.import_key);
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400);
    const found = await q.all<ExistingTransaction>(`SELECT ${cols} FROM transactions WHERE ${where} AND import_key IN (${chunk.map(() => "?").join(",")})`, [...originArgs, ...chunk]);
    for (const t of found) {
      if (seen.has(t.id)) continue;
      near.push(t);
      seen.add(t.id);
    }
  }
  return near;
}

/** Categories that may be given to a row: active ones of the same direction. */
async function categoryRule(q: Q) {
  const cats = await q.all<{ id: number; kind: string }>("SELECT id, kind FROM categories WHERE archived = 0 AND kind IN ('expense','income')");
  const kinds = new Map(cats.map((c) => [c.id, c.kind]));
  return (id: number, income: boolean) => kinds.get(id) === (income ? "income" : "expense");
}

/** Reads the file and tells, row by row, what is new, what the app already has and which category it would give. */
export async function previewStatement(q: Q, input: PreviewInput): Promise<StatementPreview> {
  const { cycle } = await targetOf(q, input.target);
  if (!(input.bytes instanceof Uint8Array) || input.bytes.length === 0) throw new InputError("O arquivo está vazio.");
  if (input.bytes.length > MAX_STATEMENT_BYTES) throw new InputError("O arquivo passa de 5 MB. Exporte um período menor.");
  const fileName = cleanName(input.file_name);
  const source = sourceOf(fileName, input.bytes);
  const warnings: string[] = [];
  let lines: StatementLine[];
  let skipped: number;
  let invalid: StatementPreview["invalid"] = [];
  let encoding: TextEncoding;
  let statementKind: StatementPreview["statement_kind"] = null;

  if (source === "ofx") {
    let ofx;
    try {
      ofx = parseOfx(input.bytes);
    } catch (err) {
      if (err instanceof OfxError) throw new InputError(err.message);
      throw err;
    }
    ({ lines, skipped, encoding } = ofx);
    statementKind = ofx.kind;
    if (ofx.kind === "card" && input.target.type === "account") warnings.push("Este OFX é de cartão de crédito, e o destino escolhido é uma conta.");
    if (ofx.kind === "bank" && input.target.type === "card") warnings.push("Este OFX é de conta, e o destino escolhido é um cartão.");
    if (ofx.currency && ofx.currency.toUpperCase() !== "BRL") warnings.push(`O arquivo está em ${ofx.currency.toUpperCase()}; os valores entram como reais.`);
  } else {
    if (!input.mapping) throw new InputError("Escolha as colunas do arquivo.");
    const csv = readCsv(input.bytes, input.mapping.delimiter);
    const width = Math.max(0, ...csv.rows.slice(0, 200).map((r) => r.length));
    const problem = mappingProblem(input.mapping, width);
    if (problem) throw new InputError(problem);
    const result = applyMapping(csv.rows, input.mapping);
    ({ lines, skipped } = result);
    invalid = result.invalid.slice(0, 50);
    if (result.invalid.length) warnings.push(`${result.invalid.length} ${result.invalid.length === 1 ? "linha não pôde ser lida e ficou" : "linhas não puderam ser lidas e ficaram"} de fora.`);
    encoding = csv.encoding;
  }

  if (!lines.length) throw new InputError("Nenhum lançamento encontrado no arquivo.");
  if (lines.length > MAX_STATEMENT_ROWS) throw new InputError("O arquivo tem mais de 5.000 lançamentos. Exporte um período menor.");

  const keyed = keyLines(lines, { card: input.target.type === "card" });
  const duplicates = findDuplicates(keyed, await existingFor(q, input.target, keyed));
  const history = await q.all<{ description: string; amount_cents: number; category_id: number }>(
    "SELECT description, amount_cents, category_id FROM transactions WHERE category_id IS NOT NULL AND type IN ('expense','income') ORDER BY date DESC, id DESC LIMIT 20000",
  );
  const categories = suggestCategories(keyed, history, await categoryRule(q));
  const rows = keyed.map((r, i) => ({ ...r, duplicate: duplicates[i], category_id: r.card_payment ? null : categories[i] }));

  return { source, file_name: fileName, encoding, statement_kind: statementKind, warnings, rows, skipped, invalid, invoice: cycle ? invoiceChoice(rows, cycle) : null };
}

/**
 * The bill of a card statement. A file that covers one bill (purchases within ~5 weeks, older installments aside) goes
 * whole to the latest bill of its dates; a longer one follows the date of each purchase.
 */
function invoiceChoice(rows: StatementRow[], cycle: { closingDay: number; dueDay: number }): { suggested: YearMonth | null; months: YearMonth[] } {
  const purchases = rows.filter((r) => !r.card_payment);
  const months = [...new Set(purchases.map((r) => invoiceMonthFor(r.date, cycle)))].sort();
  const own = purchases.filter((r) => !r.installment || r.installment.number === 1).map((r) => r.date).sort();
  const span = own.length ? (Date.parse(own[own.length - 1]) - Date.parse(own[0])) / 86_400_000 : 0;
  const latest = months[months.length - 1] ?? null;
  return { suggested: span <= 35 ? latest : null, months };
}

const cleanName = (name: unknown) => (typeof name === "string" ? name.replace(/[\\/]/g, "_").trim().slice(0, MAX_NAME) : "") || "extrato";

export type CommitRow = { import_key: string; date: IsoDate; description: string; amount_cents: number; category_id: number | null };

export type CommitInput = {
  target: Origin;
  source: StatementSource;
  file_name: string;
  /** Card only: the bill of every row; null follows the date of each purchase. */
  invoice_month: YearMonth | null;
  rows: CommitRow[];
  /** CSV only: kept as the columns of this account or card for the next file. */
  mapping?: CsvMapping | null;
};

const validIso = (value: unknown): value is IsoDate => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Creates the kept rows as lançamentos of one batch. Rows dated up to today are paid. Returns the batch and how many. */
export async function commitStatement(q: Q, input: CommitInput, today = todayIso()): Promise<{ batch_id: number; count: number }> {
  await targetOf(q, input.target);
  if (input.source !== "ofx" && input.source !== "csv") throw new InputError("Origem do arquivo inválida.");
  if (!Array.isArray(input.rows) || input.rows.length === 0) throw new InputError("Escolha ao menos um lançamento.");
  if (input.rows.length > MAX_STATEMENT_ROWS) throw new InputError("No máximo 5.000 lançamentos por importação.");
  const invoice = input.target.type === "card" ? (input.invoice_month ?? null) : null;
  if (invoice !== null && (typeof invoice !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(invoice))) throw new InputError("Fatura inválida.");
  const allowed = await categoryRule(q);
  const keys = new Set<string>();
  const rows = input.rows.map((r, i) => {
    const at = `Linha ${i + 1}: `;
    if (!r || typeof r !== "object") throw new InputError(`${at}dados inválidos.`);
    if (typeof r.import_key !== "string" || !/^[fh]:.{1,200}$/.test(r.import_key)) throw new InputError(`${at}identificação inválida.`);
    if (keys.has(r.import_key)) throw new InputError(`${at}lançamento repetido.`);
    keys.add(r.import_key);
    if (!validIso(r.date)) throw new InputError(`${at}data inválida.`);
    const description = typeof r.description === "string" ? cleanDescription(r.description) : "";
    if (!description) throw new InputError(`${at}informe uma descrição.`);
    if (!Number.isSafeInteger(r.amount_cents) || r.amount_cents === 0 || Math.abs(r.amount_cents) > 100_000_000_000) throw new InputError(`${at}valor inválido.`);
    const category = r.category_id ?? null;
    if (category !== null && (!Number.isInteger(category) || !allowed(category, r.amount_cents > 0))) throw new InputError(`${at}categoria inválida.`);
    return { ...r, description, category_id: category };
  });
  if (input.mapping) {
    const problem = mappingProblem(input.mapping, 1000);
    if (input.source !== "csv" || problem) throw new InputError(problem ?? "Colunas inválidas.");
  }

  const batch = await q.run("INSERT INTO import_batches (kind, source, file_name, account_id, card_id) VALUES ('statement', ?, ?, ?, ?)", [
    input.source,
    cleanName(input.file_name),
    input.target.type === "account" ? input.target.id : null,
    input.target.type === "card" ? input.target.id : null,
  ]);
  const batchId = batch.lastInsertRowid;
  for (const r of rows) {
    const [id] = await createTransaction(q, {
      kind: r.amount_cents < 0 ? "expense" : "income",
      description: r.description,
      amount_cents: Math.abs(r.amount_cents),
      date: r.date,
      paid: r.date <= today,
      origin: input.target,
      category_id: r.category_id,
      invoice_month: invoice ?? undefined,
    });
    await q.run("UPDATE transactions SET import_batch_id = ?, import_key = ? WHERE id = ?", [batchId, r.import_key, id]);
  }
  if (input.mapping && input.source === "csv") await setSetting(q, presetKey(input.target), JSON.stringify(input.mapping));
  return { batch_id: batchId, count: rows.length };
}

/** Removes the lançamentos of a batch, and the batch. Refused when one of them was linked to an investment since. */
export async function undoStatementBatch(q: Q, id: number): Promise<number> {
  if (!Number.isInteger(id) || id <= 0) throw new InputError("Importação não encontrada.");
  const batch = await q.get<{ kind: string }>("SELECT kind FROM import_batches WHERE id = ?", [id]);
  if (!batch || batch.kind !== "statement") throw new InputError("Importação não encontrada.");
  if (await q.get("SELECT 1 FROM transactions WHERE import_batch_id = ? AND investment_move_id IS NOT NULL", [id]))
    throw new InputError("Um lançamento desta importação foi ligado a um investimento. Remova o movimento em Investimentos antes de desfazer.");
  const { changes } = await q.run("DELETE FROM transactions WHERE import_batch_id = ?", [id]);
  await q.run("DELETE FROM import_batches WHERE id = ?", [id]);
  return changes;
}

export type StatementBatch = {
  id: number;
  source: StatementSource;
  file_name: string;
  account_id: number | null;
  card_id: number | null;
  origin_name: string | null;
  created_at: string;
  count: number;
  income_cents: number;
  expense_cents: number;
  first_date: IsoDate | null;
  last_date: IsoDate | null;
};

/** Statement imports, newest first, with what is left of each. */
export async function listStatementBatches(q: Q, limit = 50): Promise<StatementBatch[]> {
  return q.all<StatementBatch>(
    `SELECT b.id, b.source, b.file_name, b.account_id, b.card_id, coalesce(a.name, c.name) AS origin_name, b.created_at,
       count(t.id) AS count,
       coalesce(sum(CASE WHEN t.amount_cents > 0 THEN t.amount_cents END), 0) AS income_cents,
       coalesce(sum(CASE WHEN t.amount_cents < 0 THEN t.amount_cents END), 0) AS expense_cents,
       min(t.date) AS first_date, max(t.date) AS last_date
     FROM import_batches b
     LEFT JOIN accounts a ON a.id = b.account_id
     LEFT JOIN cards c ON c.id = b.card_id
     LEFT JOIN transactions t ON t.import_batch_id = b.id
     WHERE b.kind = 'statement'
     GROUP BY b.id ORDER BY b.id DESC LIMIT ?`,
    [limit],
  );
}
