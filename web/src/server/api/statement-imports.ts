import "server-only";
import type { IsoDate, YearMonth } from "@/domain/dates";
import type { StatementRow, StatementSource } from "@/domain/import/statement";
import type { CsvMapping } from "@/domain/import/statement-csv";
import type { TextEncoding } from "@/domain/import/statement-text";
import { apiFetch } from "../api-client";
import { query, segment } from "./http";
import { apiRawFetch } from "../api-client";
import type { Origin } from "./transactions";
import type { Schemas } from "./types";

// Bank statement imports (OFX and CSV) on the Spring API: the file is read and compared with what the app has there (preview),
// the rows the person keeps become one batch (commit), and the batch can be undone. The B3 import is not here.

type CsvMappingPayload = Schemas["CsvMappingRequest"];

/** StatementPreviewResponse in ledger/internal/dto: not in the generated contract yet. */
type PreviewPayload = {
  source: "OFX" | "CSV";
  fileName: string;
  encoding: "UTF_8" | "UTF_16LE" | "WINDOWS_1252";
  statementKind: "BANK" | "CARD" | "UNKNOWN" | null;
  warnings: string[];
  rows: {
    line: number;
    date: string;
    description: string;
    amountCents: number;
    importKey: string;
    installment: { number: number; total: number } | null;
    cardPayment: boolean;
    duplicate: { reason: "KEY" | "SIMILAR"; transactionId: string } | null;
    categoryId: string | null;
  }[];
  skipped: number;
  invalid: { line: number; reason: string }[];
  invoice: { suggested: string | null; months: string[] } | null;
};

/** StatementBatchResponse in ledger/internal/dto: not in the generated contract yet. */
type BatchPayload = {
  id: string;
  source: "OFX" | "CSV";
  fileName: string;
  accountId: string | null;
  cardId: string | null;
  originName: string | null;
  createdAt: string;
  count: number;
  incomeCents: number;
  expenseCents: number;
  firstDate: string | null;
  lastDate: string | null;
};

export type PreviewRow = StatementRow & {
  duplicate: { reason: "key" | "similar"; transaction_id: string } | null;
  category_id: string | null;
};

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

export type CommitRow = {
  import_key: string;
  date: IsoDate;
  description: string;
  amount_cents: number;
  category_id: string | null;
  /** The reason the preview gave for a duplicate the person ticked anyway; the API then imports the row again. */
  kept_duplicate?: "key" | "similar" | null;
};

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

export type StatementBatch = {
  id: string;
  source: StatementSource;
  file_name: string;
  account_id: string | null;
  card_id: string | null;
  origin_name: string | null;
  created_at: string;
  count: number;
  income_cents: number;
  expense_cents: number;
  first_date: IsoDate | null;
  last_date: IsoDate | null;
};

const DELIMITERS = { ";": "SEMICOLON", ",": "COMMA", "\t": "TAB" } as const;
const DELIMITER_SYMBOLS = { SEMICOLON: ";", COMMA: ",", TAB: "\t" } as const;
const ENCODINGS = { UTF_8: "utf-8", UTF_16LE: "utf-16le", WINDOWS_1252: "windows-1252" } as const;

const lower = <T extends string>(value: string) => value.toLowerCase() as T;

/** Exactly one of accountId and cardId, as the API takes the target. */
const targetParams = (target: Origin) => (target.type === "account" ? { accountId: target.id } : { cardId: target.id });

function toMappingPayload(m: CsvMapping): CsvMappingPayload {
  return {
    delimiter: DELIMITERS[m.delimiter],
    skip: m.skip,
    header: m.header,
    date: m.date,
    description: m.description,
    amountMode: m.amount_mode === "single" ? "SINGLE" : "SPLIT",
    amount: m.amount,
    debit: m.debit,
    credit: m.credit,
    dateFormat: m.date_format === "dmy" ? "DMY" : "YMD",
    decimal: m.decimal === "comma" ? "COMMA" : "DOT",
    invert: m.invert,
  };
}

function toMapping(m: CsvMappingPayload): CsvMapping {
  return {
    delimiter: DELIMITER_SYMBOLS[m.delimiter],
    skip: m.skip ?? 0,
    header: m.header ?? false,
    date: m.date ?? 0,
    description: m.description ?? 0,
    amount_mode: lower(m.amountMode),
    amount: m.amount ?? null,
    debit: m.debit ?? null,
    credit: m.credit ?? null,
    date_format: lower(m.dateFormat),
    // The screens only know the two separators; "auto" is never saved by them.
    decimal: m.decimal === "DOT" ? "dot" : "comma",
    invert: m.invert ?? false,
  };
}

/** The CSV columns saved for the account or card; null when none (or no longer valid). */
export async function readCsvPreset(target: Origin): Promise<CsvMapping | null> {
  const preset = await apiFetch<CsvMappingPayload | undefined>(`/imports/statements/csv-preset${query(targetParams(target))}`);
  return preset ? toMapping(preset) : null;
}

/** Reads a file and tells, row by row, what is new, what the app already has and which category it would give. Saves nothing. */
export async function previewStatement(input: PreviewInput): Promise<StatementPreview> {
  const response = await apiRawFetch(`/imports/statements/preview${query({ ...targetParams(input.target), mapping: input.mapping ? JSON.stringify(toMappingPayload(input.mapping)) : undefined })}`, {
    method: "POST",
    body: input.bytes,
    contentLength: input.bytes.length,
    headers: { "X-File-Name": encodeURIComponent(input.file_name) },
  });
  const p = (await response.json()) as PreviewPayload;
  return {
    source: lower(p.source),
    file_name: p.fileName,
    encoding: ENCODINGS[p.encoding],
    statement_kind: p.statementKind ? lower<NonNullable<StatementPreview["statement_kind"]>>(p.statementKind) : null,
    warnings: p.warnings,
    rows: p.rows.map((r) => ({
      line: r.line,
      date: r.date,
      description: r.description,
      amount_cents: r.amountCents,
      // The API gives the key, not the bank's own transaction id.
      fitid: null,
      import_key: r.importKey,
      installment: r.installment,
      card_payment: r.cardPayment,
      duplicate: r.duplicate && { reason: lower(r.duplicate.reason), transaction_id: r.duplicate.transactionId },
      category_id: r.categoryId,
    })),
    skipped: p.skipped,
    invalid: p.invalid,
    invoice: p.invoice,
  };
}

/** Creates the rows the person kept as lançamentos of one batch. Returns the batch and how many. */
export async function commitStatement(input: CommitInput): Promise<{ batch_id: string; count: number }> {
  const created = await apiFetch<Schemas["StatementCommitResponse"]>("/imports/statements", {
    method: "POST",
    json: {
      ...targetParams(input.target),
      source: input.source === "ofx" ? "OFX" : "CSV",
      fileName: input.file_name,
      invoiceMonth: input.invoice_month,
      rows: input.rows.map((r) => ({ importKey: r.import_key, date: r.date, description: r.description, amountCents: r.amount_cents, categoryId: r.category_id, keptDuplicate: r.kept_duplicate ? (r.kept_duplicate.toUpperCase() as "KEY" | "SIMILAR") : null })),
      mapping: input.mapping ? toMappingPayload(input.mapping) : undefined,
    } satisfies Partial<Schemas["StatementCommitRequest"]>,
  });
  return { batch_id: created.batchId, count: created.count };
}

/** Removes the lançamentos of a batch, and the batch. Answers how many went. */
export async function undoStatementBatch(id: string): Promise<number> {
  return (await apiFetch<{ count: number }>(`/imports/statements/${segment(id)}`, { method: "DELETE" })).count;
}

/** Statement imports, newest first, with what is left of each. */
export async function listStatementBatches(limit = 50): Promise<StatementBatch[]> {
  const rows = await apiFetch<BatchPayload[]>(`/imports/statements${query({ limit })}`);
  return rows.map((b) => ({
    id: b.id,
    source: lower(b.source),
    file_name: b.fileName,
    account_id: b.accountId,
    card_id: b.cardId,
    origin_name: b.originName,
    created_at: b.createdAt,
    count: b.count,
    income_cents: b.incomeCents,
    expense_cents: b.expenseCents,
    first_date: b.firstDate,
    last_date: b.lastDate,
  }));
}
