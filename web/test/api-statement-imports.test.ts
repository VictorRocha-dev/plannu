import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn(), allow: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/session-token", () => ({ currentTokens: async () => ({ accessToken: "at-1" }) }));
vi.mock("../src/server/rate-limit", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/server/rate-limit")>()), allow: mocks.allow }));
vi.mock("../src/server/api-client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import type { CsvMapping } from "../src/domain/import/statement-csv";
import * as s from "../src/server/api/statement-imports";
import { commitStatementAction, csvPresetAction, previewStatementAction, undoStatementImportAction } from "../src/server/api/statement-imports-actions";

const ACC = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const CAT = "33333333-3333-4333-8333-333333333333";
const TX = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BATCH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const mapping: CsvMapping = { delimiter: ";", skip: 1, header: true, date: 0, description: 1, amount_mode: "single", amount: 2, debit: null, credit: null, date_format: "dmy", decimal: "comma", invert: false };
const mappingPayload = { delimiter: "SEMICOLON", skip: 1, header: true, date: 0, description: 1, amountMode: "SINGLE", amount: 2, debit: null, credit: null, dateFormat: "DMY", decimal: "COMMA", invert: false };

const previewPayload = (over: Record<string, unknown> = {}) => ({
  source: "OFX",
  fileName: "extrato.ofx",
  encoding: "WINDOWS_1252",
  statementKind: "BANK",
  warnings: ["Aviso"],
  rows: [
    { line: 1, date: "2026-12-02", description: "PADARIA", amountCents: -1850, importKey: "f:123", installment: null, cardPayment: false, duplicate: { reason: "KEY", transactionId: TX }, categoryId: CAT },
    { line: 2, date: "2026-12-03", description: "COMPRA 2/3", amountCents: -9000, importKey: "h:abc:0", installment: { number: 2, total: 3 }, cardPayment: false, duplicate: { reason: "SIMILAR", transactionId: TX }, categoryId: null },
    { line: 3, date: "2026-12-04", description: "PAGAMENTO RECEBIDO", amountCents: 5000, importKey: "h:def:0", installment: null, cardPayment: true, duplicate: null, categoryId: null },
  ],
  skipped: 2,
  invalid: [{ line: 9, reason: "Data inválida." }],
  invoice: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ userId: "u1" });
  mocks.allow.mockReturnValue(true);
});
afterEach(() => vi.unstubAllGlobals());

describe("previewStatement", () => {
  it("sends the file raw with the target, the columns and the encoded name, and maps the rows back", async () => {
    const fetchMock = vi.fn(async () => Response.json(previewPayload({ invoice: { suggested: "2027-01", months: ["2027-01"] } })));
    vi.stubGlobal("fetch", fetchMock);
    const bytes = new TextEncoder().encode("data;desc;valor");
    const result = await s.previewStatement({ bytes, file_name: "Extrato dezembro é.csv", target: { type: "card", id: CARD }, mapping });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/imports/statements/preview");
    expect(parsed.searchParams.get("cardId")).toBe(CARD);
    expect(parsed.searchParams.has("accountId")).toBe(false);
    expect(JSON.parse(parsed.searchParams.get("mapping")!)).toEqual(mappingPayload);
    const headers = new Headers(init.headers);
    expect(decodeURIComponent(headers.get("x-file-name")!)).toBe("Extrato dezembro é.csv");
    expect(headers.get("content-length")).toBe(String(bytes.length));
    expect(init.method).toBe("POST");
    expect(result).toEqual({
      source: "ofx",
      file_name: "extrato.ofx",
      encoding: "windows-1252",
      statement_kind: "bank",
      warnings: ["Aviso"],
      rows: [
        { line: 1, date: "2026-12-02", description: "PADARIA", amount_cents: -1850, fitid: null, import_key: "f:123", installment: null, card_payment: false, duplicate: { reason: "key", transaction_id: TX }, category_id: CAT },
        { line: 2, date: "2026-12-03", description: "COMPRA 2/3", amount_cents: -9000, fitid: null, import_key: "h:abc:0", installment: { number: 2, total: 3 }, card_payment: false, duplicate: { reason: "similar", transaction_id: TX }, category_id: null },
        { line: 3, date: "2026-12-04", description: "PAGAMENTO RECEBIDO", amount_cents: 5000, fitid: null, import_key: "h:def:0", installment: null, card_payment: true, duplicate: null, category_id: null },
      ],
      skipped: 2,
      invalid: [{ line: 9, reason: "Data inválida." }],
      invoice: { suggested: "2027-01", months: ["2027-01"] },
    });
  });

  it("targets an account and leaves the columns out for an OFX", async () => {
    const fetchMock = vi.fn(async () => Response.json(previewPayload({ source: "CSV", encoding: "UTF_8", statementKind: null })));
    vi.stubGlobal("fetch", fetchMock);
    const result = await s.previewStatement({ bytes: new Uint8Array([1]), file_name: "x.ofx", target: { type: "account", id: ACC } });
    const parsed = new URL((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(parsed.searchParams.get("accountId")).toBe(ACC);
    expect(parsed.searchParams.has("mapping")).toBe(false);
    expect(result).toMatchObject({ source: "csv", encoding: "utf-8", statement_kind: null });
  });

  it("lets the API's text through when it refuses the file", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ title: "Erro", status: 400, detail: "Use um arquivo .ofx ou .csv." }), { status: 400, headers: { "content-type": "application/problem+json" } }));
    await expect(s.previewStatement({ bytes: new Uint8Array([1]), file_name: "x.pdf", target: { type: "account", id: ACC } })).rejects.toMatchObject({ status: 400, detail: "Use um arquivo .ofx ou .csv." });
  });
});

describe("csv columns", () => {
  it("reads the saved columns back as the screens' mapping", async () => {
    mocks.apiFetch.mockResolvedValue({ ...mappingPayload, delimiter: "TAB", amountMode: "SPLIT", amount: null, debit: 3, credit: 4, dateFormat: "YMD", decimal: "DOT", invert: true });
    expect(await s.readCsvPreset({ type: "account", id: ACC })).toEqual({ delimiter: "\t", skip: 1, header: true, date: 0, description: 1, amount_mode: "split", amount: null, debit: 3, credit: 4, date_format: "ymd", decimal: "dot", invert: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/imports/statements/csv-preset?accountId=${ACC}`);
  });

  it("answers null when none is kept (204) and treats 'auto' as the comma", async () => {
    mocks.apiFetch.mockResolvedValueOnce(undefined);
    expect(await s.readCsvPreset({ type: "card", id: CARD })).toBeNull();
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/imports/statements/csv-preset?cardId=${CARD}`);
    mocks.apiFetch.mockResolvedValueOnce({ ...mappingPayload, decimal: "AUTO", delimiter: "COMMA" });
    expect(await s.readCsvPreset({ type: "card", id: CARD })).toMatchObject({ decimal: "comma", delimiter: "," });
  });
});

describe("commit, undo and list", () => {
  it("commits the kept rows as one batch", async () => {
    mocks.apiFetch.mockResolvedValue({ batchId: BATCH, count: 1 });
    const done = await s.commitStatement({
      target: { type: "card", id: CARD },
      source: "csv",
      file_name: "fatura.csv",
      invoice_month: "2027-01",
      rows: [
        { import_key: "h:abc:0", date: "2026-12-03", description: "COMPRA", amount_cents: -9000, category_id: CAT },
        { import_key: "h:abc:1", date: "2026-12-03", description: "COMPRA", amount_cents: -9000, category_id: null, kept_duplicate: "key" },
        { import_key: "h:abc:2", date: "2026-12-04", description: "CAFE", amount_cents: -900, category_id: null, kept_duplicate: "similar" },
      ],
      mapping,
    });
    expect(done).toEqual({ batch_id: BATCH, count: 1 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/imports/statements", {
      method: "POST",
      json: {
        cardId: CARD,
        source: "CSV",
        fileName: "fatura.csv",
        invoiceMonth: "2027-01",
        rows: [
          { importKey: "h:abc:0", date: "2026-12-03", description: "COMPRA", amountCents: -9000, categoryId: CAT, keptDuplicate: null },
          { importKey: "h:abc:1", date: "2026-12-03", description: "COMPRA", amountCents: -9000, categoryId: null, keptDuplicate: "KEY" },
          { importKey: "h:abc:2", date: "2026-12-04", description: "CAFE", amountCents: -900, categoryId: null, keptDuplicate: "SIMILAR" },
        ],
        mapping: mappingPayload,
      },
    });
  });

  it("commits an OFX to an account without columns", async () => {
    mocks.apiFetch.mockResolvedValue({ batchId: BATCH, count: 2 });
    await s.commitStatement({ target: { type: "account", id: ACC }, source: "ofx", file_name: "a.ofx", invoice_month: null, rows: [] });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/imports/statements", { method: "POST", json: expect.objectContaining({ accountId: ACC, source: "OFX", invoiceMonth: null, mapping: undefined }) });
  });

  it("undoes a batch and answers how many lançamentos went", async () => {
    mocks.apiFetch.mockResolvedValue({ count: 12 });
    expect(await s.undoStatementBatch(BATCH)).toBe(12);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/imports/statements/${BATCH}`, { method: "DELETE" });
  });

  it("lists the batches in the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue([{ id: BATCH, source: "OFX", fileName: "a.ofx", accountId: ACC, cardId: null, originName: "Itaú", createdAt: "2026-12-21T10:00:00Z", count: 3, incomeCents: 5000, expenseCents: -7000, firstDate: "2026-12-01", lastDate: "2026-12-20" }]);
    expect(await s.listStatementBatches()).toEqual([
      { id: BATCH, source: "ofx", file_name: "a.ofx", account_id: ACC, card_id: null, origin_name: "Itaú", created_at: "2026-12-21T10:00:00Z", count: 3, income_cents: 5000, expense_cents: -7000, first_date: "2026-12-01", last_date: "2026-12-20" },
    ]);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/imports/statements?limit=50");
    await s.listStatementBatches(5);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/imports/statements?limit=5");
  });
});

describe("server actions", () => {
  const form = (fields: Record<string, string | File>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const ofx = () => new File(["<OFX></OFX>"], "extrato.ofx");

  it("preview reads the form, counts the import and answers the rows", async () => {
    const fetchMock = vi.fn(async () => Response.json(previewPayload()));
    vi.stubGlobal("fetch", fetchMock);
    const r = await previewStatementAction(form({ file: ofx(), target: `a${ACC}`, mapping: JSON.stringify(mapping) }));
    expect(r).toMatchObject({ ok: true, data: { source: "ofx", rows: [{ import_key: "f:123" }, {}, {}] } });
    expect(mocks.allow).toHaveBeenCalledWith("import", ["u1", "203.0.113.9"]);
    const parsed = new URL((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(parsed.searchParams.get("accountId")).toBe(ACC);
    expect(JSON.parse(parsed.searchParams.get("mapping")!)).toEqual(mappingPayload);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("preview ignores unreadable columns, and refuses what is not a file, a target or a size", async () => {
    const fetchMock = vi.fn(async () => Response.json(previewPayload()));
    vi.stubGlobal("fetch", fetchMock);
    expect((await previewStatementAction(form({ file: ofx(), target: `c${CARD}`, mapping: "{nope" }))).ok).toBe(true);
    expect(new URL((fetchMock.mock.calls[0] as unknown as [string])[0]).searchParams.has("mapping")).toBe(false);
    expect(await previewStatementAction({} as FormData)).toEqual({ ok: false, error: "Envie um arquivo." });
    expect(await previewStatementAction(form({ target: `a${ACC}` }))).toEqual({ ok: false, error: "Envie um arquivo." });
    expect(await previewStatementAction(form({ file: ofx(), target: "x1" }))).toEqual({ ok: false, error: "Escolha a conta ou o cartão." });
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.ofx");
    expect(await previewStatementAction(form({ file: big, target: `a${ACC}` }))).toEqual({ ok: false, error: "O arquivo passa de 5 MB. Exporte um período menor." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("preview and commit stop when the person is over the limit", async () => {
    mocks.allow.mockReturnValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const wait = "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.";
    expect(await previewStatementAction(form({ file: ofx(), target: `a${ACC}` }))).toEqual({ ok: false, error: wait });
    expect(await commitStatementAction({ target: { type: "account", id: ACC }, source: "ofx", file_name: "a.ofx", invoice_month: null, rows: [] })).toEqual({ ok: false, error: wait });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("preview shows the API's text for the file, and its own message for a failure", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ title: "Erro", status: 400, detail: "O arquivo está vazio." }), { status: 400, headers: { "content-type": "application/problem+json" } }));
    expect(await previewStatementAction(form({ file: ofx(), target: `a${ACC}` }))).toEqual({ ok: false, error: "O arquivo está vazio." });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    expect(await previewStatementAction(form({ file: ofx(), target: `a${ACC}` }))).toEqual({ ok: false, error: "Não foi possível ler o arquivo." });
    log.mockRestore();
  });

  it("commit refreshes the pages and refuses a missing target", async () => {
    mocks.apiFetch.mockResolvedValue({ batchId: BATCH, count: 2 });
    expect(await commitStatementAction({ target: { type: "account", id: ACC }, source: "ofx", file_name: "a.ofx", invoice_month: null, rows: [] })).toEqual({ ok: true, data: { batch_id: BATCH, count: 2 } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(await commitStatementAction({ source: "ofx" } as never)).toEqual({ ok: false, error: "Escolha a conta ou o cartão." });
    expect(await commitStatementAction(null as never)).toEqual({ ok: false, error: "Escolha a conta ou o cartão." });
  });

  it("undo answers the count, preset answers the columns", async () => {
    mocks.apiFetch.mockResolvedValue({ count: 4 });
    expect(await undoStatementImportAction(BATCH)).toEqual({ ok: true, data: 4 });
    mocks.apiFetch.mockResolvedValue(mappingPayload);
    expect(await csvPresetAction({ type: "account", id: ACC })).toEqual({ ok: true, data: mapping });
    expect(await csvPresetAction({ type: "bank", id: ACC } as never)).toEqual({ ok: false, error: "Escolha a conta ou o cartão." });
  });
});
