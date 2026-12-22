import { beforeEach, describe, expect, it } from "vitest";
import { guessMapping, readCsv } from "@/domain/import/statement-csv";
import { commitStatement, listStatementBatches, previewStatement, readCsvPreset, undoStatementBatch, type CommitRow } from "@/server/import/statements";
import { createTransaction, saveAccount, saveCard, saveCategory } from "@/server/mutations";
import { createDb, migrate, sql, type Q } from "@/server/sql";

// Synthetic statements only.

let q: Q;
let account: number;
let card: number;
let food: number;
let salary: number;

const enc = (text: string) => new TextEncoder().encode(text);

const bankOfx = (trns: string) => `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST><DTSTART>20261101<DTEND>20261130
${trns}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const FILE = bankOfx(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-15.00<FITID>T1<MEMO>PADARIA SOL</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105<TRNAMT>-200.00<FITID>T2<MEMO>COMPRA CARTAO POSTO LUA</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>5000.00<FITID>T3<MEMO>SALARIO EMPRESA FICTICIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220<TRNAMT>-30.00<FITID>T4<MEMO>MERCADO FUTURO</STMTTRN>`);

const target = () => ({ type: "account" as const, id: account });
const rowsOf = (rows: { import_key: string; date: string; description: string; amount_cents: number; category_id: number | null }[]): CommitRow[] =>
  rows.map(({ import_key, date, description, amount_cents, category_id }) => ({ import_key, date, description, amount_cents, category_id }));

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  account = await saveAccount(q, { name: "Banco Exemplo" });
  card = await saveCard(q, { name: "Cartão Exemplo", limit_cents: 500000, closing_day: 4, due_day: 10, payment_account_id: account });
  food = await saveCategory(q, { name: "Alimentação", kind: "expense", color: "ff0000", icon: "food" });
  salary = await saveCategory(q, { name: "Salário", kind: "income", color: "0000ff", icon: "money" });
});

describe("previewStatement", () => {
  it("marks lançamentos the app already has and suggests categories", async () => {
    // Synced from elsewhere: no import key, a typed description, one day off.
    await createTransaction(q, { kind: "expense", description: "Posto Lua", amount_cents: 20000, date: "2026-11-06", paid: true, origin: target(), category_id: null });
    await createTransaction(q, { kind: "expense", description: "Padaria Sol", amount_cents: 900, date: "2026-10-01", paid: true, origin: target(), category_id: food });
    await createTransaction(q, { kind: "income", description: "Salário Empresa", amount_cents: 480000, date: "2026-10-10", paid: true, origin: target(), category_id: salary });

    const preview = await previewStatement(q, { bytes: enc(FILE), file_name: "extrato.ofx", target: target() });
    expect(preview.source).toBe("ofx");
    expect(preview.statement_kind).toBe("bank");
    expect(preview.invoice).toBeNull();
    expect(preview.rows.map((r) => [r.import_key, r.duplicate?.reason ?? null, r.category_id])).toEqual([
      ["f:T1", null, food],
      ["f:T2", "similar", null],
      ["f:T3", null, salary],
      ["f:T4", null, null],
    ]);
  });

  it("warns when an OFX of a card goes to an account, and refuses empty or foreign files", async () => {
    const cardFile = FILE.replace("<BANKMSGSRSV1><STMTTRNRS><STMTRS>", "<CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>").replace("</STMTRS></STMTTRNRS></BANKMSGSRSV1>", "</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>");
    expect((await previewStatement(q, { bytes: enc(cardFile), file_name: "cartao.ofx", target: target() })).warnings[0]).toMatch(/cartão/);
    await expect(previewStatement(q, { bytes: enc(bankOfx("")), file_name: "x.ofx", target: target() })).rejects.toThrow(/Nenhum lançamento/);
    await expect(previewStatement(q, { bytes: enc("oi"), file_name: "x.pdf", target: target() })).rejects.toThrow(/\.ofx ou \.csv/);
    await expect(previewStatement(q, { bytes: enc(FILE), file_name: "x.ofx", target: { type: "account", id: 999 } })).rejects.toThrow(/Conta não encontrada/);
  });

  it("refuses files over 5 MB", async () => {
    await expect(previewStatement(q, { bytes: new Uint8Array(5 * 1024 * 1024 + 1), file_name: "x.ofx", target: target() })).rejects.toThrow(/5 MB/);
  });

  it("refuses files over the row limit", async () => {
    const many = Array.from({ length: 5001 }, (_, i) => `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-1.00<FITID>M${i}<MEMO>X</STMTTRN>`).join("\n");
    await expect(previewStatement(q, { bytes: enc(bankOfx(many)), file_name: "x.ofx", target: target() })).rejects.toThrow(/5\.000/);
  });

  it("needs the columns of a CSV and reads it with them", async () => {
    const text = "Data;Descrição;Valor\n03/11/2026;Padaria Sol;-15,00\n";
    await expect(previewStatement(q, { bytes: enc(text), file_name: "x.csv", target: target() })).rejects.toThrow(/colunas/);
    const csv = readCsv(enc(text));
    const preview = await previewStatement(q, { bytes: enc(text), file_name: "x.csv", target: target(), mapping: guessMapping(csv.rows, csv.delimiter) });
    expect(preview.rows.map((r) => [r.date, r.description, r.amount_cents])).toEqual([["2026-11-03", "Padaria Sol", -1500]]);
  });

  it("suggests one bill for a card statement and leaves card payments out of the categories", async () => {
    const file = `<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261006<TRNAMT>-50.00<FITID>C1<MEMO>LIVRARIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102<TRNAMT>-80.00<FITID>C2<MEMO>FARMACIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260801<TRNAMT>-100.00<FITID>C3<MEMO>LOJA PARC 04/10</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261010<TRNAMT>900.00<FITID>C4<MEMO>PAGAMENTO RECEBIDO</STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const preview = await previewStatement(q, { bytes: enc(file), file_name: "fatura.ofx", target: { type: "card", id: card } });
    // Closing day 4: purchases from 05/10 to 04/11 are in the bill due in November.
    expect(preview.invoice).toEqual({ suggested: "2026-11", months: ["2026-08", "2026-11"] });
    expect(preview.rows.map((r) => r.card_payment)).toEqual([false, false, false, true]);
  });
});

describe("commitStatement and undo", () => {
  it("creates one batch through the creation path: paid up to today, future ones pending", async () => {
    const preview = await previewStatement(q, { bytes: enc(FILE), file_name: "extrato.ofx", target: target() });
    const r = await commitStatement(q, { target: target(), source: "ofx", file_name: "extrato.ofx", invoice_month: null, rows: rowsOf(preview.rows) }, "2026-12-15");
    expect(r.count).toBe(4);
    const saved = await q.all<{ type: string; amount_cents: number; date: string; paid: number; import_batch_id: number; import_key: string; account_id: number }>(
      "SELECT type, amount_cents, date, paid, import_batch_id, import_key, account_id FROM transactions ORDER BY date",
    );
    expect(saved.map((t) => [t.type, t.amount_cents, t.paid, t.import_key])).toEqual([
      ["expense", -1500, 1, "f:T1"],
      ["expense", -20000, 1, "f:T2"],
      ["income", 500000, 1, "f:T3"],
      ["expense", -3000, 0, "f:T4"],
    ]);
    expect(new Set(saved.map((t) => t.import_batch_id))).toEqual(new Set([r.batch_id]));

    // The same file again: every row is already there.
    const again = await previewStatement(q, { bytes: enc(FILE), file_name: "extrato.ofx", target: target() });
    expect(again.rows.every((row) => row.duplicate?.reason === "key")).toBe(true);

    const [batch] = await listStatementBatches(q);
    expect(batch).toMatchObject({ id: r.batch_id, source: "ofx", file_name: "extrato.ofx", origin_name: "Banco Exemplo", count: 4, income_cents: 500000, expense_cents: -24500 });

    expect(await undoStatementBatch(q, r.batch_id)).toBe(4);
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM transactions"))!.n).toBe(0);
    expect(await listStatementBatches(q)).toEqual([]);
  });

  it("puts card rows in the chosen bill, keeping their purchase date", async () => {
    const rows: CommitRow[] = [
      { import_key: "f:C1", date: "2026-10-06", description: "LIVRARIA", amount_cents: -5000, category_id: null },
      { import_key: "f:C3", date: "2026-08-01", description: "LOJA PARC 04/10", amount_cents: -10000, category_id: null },
    ];
    await commitStatement(q, { target: { type: "card", id: card }, source: "ofx", file_name: "f.ofx", invoice_month: "2026-11", rows }, "2026-12-15");
    const saved = await q.all<{ card_id: number; account_id: number | null; invoice_month: string; purchase_date: string; paid: number }>("SELECT card_id, account_id, invoice_month, purchase_date, paid FROM transactions ORDER BY id");
    expect(saved).toEqual([
      { card_id: card, account_id: null, invoice_month: "2026-11", purchase_date: "2026-10-06", paid: 1 },
      { card_id: card, account_id: null, invoice_month: "2026-11", purchase_date: "2026-08-01", paid: 1 },
    ]);
    // Without a chosen bill, each purchase goes to the bill of its date.
    await commitStatement(q, { target: { type: "card", id: card }, source: "ofx", file_name: "f.ofx", invoice_month: null, rows: [{ ...rows[0], import_key: "f:C9" }] }, "2026-12-15");
    expect((await q.get<{ invoice_month: string }>("SELECT invoice_month FROM transactions ORDER BY id DESC"))!.invoice_month).toBe("2026-11");
  });

  it("validates every row and writes nothing when one is wrong", async () => {
    const ok: CommitRow = { import_key: "f:A", date: "2026-11-03", description: "Padaria", amount_cents: -1500, category_id: food };
    const commit = (rows: CommitRow[]) => commitStatement(q, { target: target(), source: "ofx", file_name: "x.ofx", invoice_month: null, rows });
    await expect(commit([])).rejects.toThrow(/ao menos um/);
    await expect(commit([ok, { ...ok, import_key: "f:B", date: "2026-02-30" }])).rejects.toThrow(/Linha 2: data inválida/);
    await expect(commit([{ ...ok, amount_cents: 0 }])).rejects.toThrow(/valor inválido/);
    await expect(commit([{ ...ok, amount_cents: 1500 }])).rejects.toThrow(/categoria inválida/);
    await expect(commit([{ ...ok, import_key: "x" }])).rejects.toThrow(/identificação/);
    await expect(commit([ok, ok])).rejects.toThrow(/repetido/);
    await expect(commit([{ ...ok, description: "   " }])).rejects.toThrow(/descrição/);
    await expect(commitStatement(q, { target: { type: "card", id: 999 }, source: "ofx", file_name: "x", invoice_month: null, rows: [ok] })).rejects.toThrow(/Cartão não encontrado/);
  });

  it("saves the CSV columns of the account for the next file", async () => {
    const csv = readCsv(enc("Data;Descrição;Valor\n03/11/2026;Padaria;-15,00\n"));
    const mapping = guessMapping(csv.rows, csv.delimiter);
    expect(await readCsvPreset(q, target())).toBeNull();
    await commitStatement(q, { target: target(), source: "csv", file_name: "x.csv", invoice_month: null, mapping, rows: [{ import_key: "h:abc:0", date: "2026-11-03", description: "Padaria", amount_cents: -1500, category_id: null }] });
    expect(await readCsvPreset(q, target())).toEqual(mapping);
    expect(await readCsvPreset(q, { type: "card", id: card })).toBeNull();
  });

  it("refuses to undo a batch with a lançamento linked to an investment since", async () => {
    const r = await commitStatement(q, { target: target(), source: "ofx", file_name: "x.ofx", invoice_month: null, rows: [{ import_key: "f:A", date: "2026-11-03", description: "Aplicação", amount_cents: -1500, category_id: null }] });
    await q.run("UPDATE transactions SET investment_move_id = 1, investment_kind = 'gain' WHERE import_batch_id = ?", [r.batch_id]);
    await expect(undoStatementBatch(q, r.batch_id)).rejects.toThrow(/investimento/);
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM transactions"))!.n).toBe(1);
    await expect(undoStatementBatch(q, 9999)).rejects.toThrow(/não encontrada/);
  });
});
