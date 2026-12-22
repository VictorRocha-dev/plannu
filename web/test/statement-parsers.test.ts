// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { describe, expect, it } from "vitest";
import { declaredEncoding, ofxDate, parseOfx } from "@/domain/import/ofx";
import { keyLines, type StatementLine } from "@/domain/import/statement";
import { applyMapping, detectDelimiter, guessMapping, mappingProblem, readCsv, splitCsv } from "@/domain/import/statement-csv";
import { findDuplicates, suggestCategories } from "@/domain/import/statement-match";
import { decodeBytes, installmentOf, isCardPayment, parseAmountCents, parseDateText, similarDescriptions } from "@/domain/import/statement-text";

// Every fixture is synthetic: made-up banks, people and stores.

const enc = (text: string) => new TextEncoder().encode(text);
/** Latin-1 bytes of a string (only for characters below 256). */
const latin1 = (text: string) => Uint8Array.from([...text].map((ch) => ch.charCodeAt(0)));

const SGML_HEADER = `OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\nCOMPRESSION:NONE\r\nOLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n\r\n`;

const bankSgml = (trns: string) =>
  `${SGML_HEADER}<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261130120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0000<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261101<DTEND>20261130
${trns}
</BANKTRANLIST>
<LEDGERBAL><BALAMT>100.00<DTASOF>20261130</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("statement text", () => {
  it("reads amounts with a comma or a dot decimal, signs and suffixes", () => {
    expect(parseAmountCents("1.234,56")).toBe(123456);
    expect(parseAmountCents("-12.50")).toBe(-1250);
    expect(parseAmountCents("-123,4")).toBe(-12340);
    expect(parseAmountCents("R$ -1.234,56")).toBe(-123456);
    expect(parseAmountCents("(12,50)")).toBe(-1250);
    expect(parseAmountCents("12,50-")).toBe(-1250);
    expect(parseAmountCents("12,50 D")).toBe(-1250);
    expect(parseAmountCents("12,50 C")).toBe(1250);
    expect(parseAmountCents("1,234.56")).toBe(123456);
    expect(parseAmountCents("1.234.567")).toBe(123456700);
    expect(parseAmountCents("+50")).toBe(5000);
    expect(parseAmountCents("10.005")).toBe(1001);
    expect(parseAmountCents("1.234", "comma")).toBe(123400);
    expect(parseAmountCents("abc")).toBeNull();
    expect(parseAmountCents("")).toBeNull();
  });

  it("reads pt-BR and ISO dates and refuses impossible ones", () => {
    expect(parseDateText("05/11/2026", "dmy")).toBe("2026-11-05");
    expect(parseDateText("5/1/26", "dmy")).toBe("2026-01-05");
    expect(parseDateText("2026-11-05", "ymd")).toBe("2026-11-05");
    expect(parseDateText("2026-11-05T10:20:00", "ymd")).toBe("2026-11-05");
    expect(parseDateText("31/02/2026", "dmy")).toBeNull();
    expect(parseDateText("2026-11-05", "dmy")).toBeNull();
  });

  it("finds installments and card payments", () => {
    expect(installmentOf("LOJA EXEMPLO PARC 02/10")).toEqual({ number: 2, total: 10 });
    expect(installmentOf("Compra - Parcela 3/12")).toEqual({ number: 3, total: 12 });
    expect(installmentOf("LOJA EXEMPLO 01/03")).toEqual({ number: 1, total: 3 });
    expect(installmentOf("Mercado Central")).toBeNull();
    expect(isCardPayment("PAGAMENTO RECEBIDO", 50000)).toBe(true);
    expect(isCardPayment("Pagamento em 05 NOV", 50000)).toBe(true);
    expect(isCardPayment("PAGAMENTO RECEBIDO", -50000)).toBe(false);
    expect(isCardPayment("ESTORNO LOJA", 1000)).toBe(false);
  });

  it("compares descriptions by their meaningful words", () => {
    expect(similarDescriptions("PIX ENVIADO Fulano de Tal", "Fulano")).toBe(true);
    expect(similarDescriptions("COMPRA CARTAO PADARIA SOL", "Padaria Sol")).toBe(true);
    expect(similarDescriptions("PADARIA SOL", "POSTO LUA")).toBe(false);
  });

  it("decodes UTF-8 and windows-1252, trusting the bytes over a wrong declaration", () => {
    expect(decodeBytes(latin1("Padaria São João"), "windows-1252").text).toBe("Padaria São João");
    expect(decodeBytes(enc("Padaria São João"), "windows-1252")).toEqual({ text: "Padaria São João", encoding: "utf-8" });
    expect(decodeBytes(latin1("Padaria São João"), "utf-8")).toEqual({ text: "Padaria São João", encoding: "windows-1252" });
    expect(decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("Ação")])).text).toBe("Ação");
  });
});

describe("parseOfx", () => {
  it("reads an OFX 1.x bank statement in windows-1252 with unclosed tags", () => {
    const file = bankSgml(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103120000[-3:BRT]<TRNAMT>-45,90<FITID>A1<MEMO>PADARIA SÃO JOÃO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>2500.00<FITID>A2<NAME>SALARIO EMPRESA FICTICIA</STMTTRN>
<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261101<TRNAMT>0.00<FITID>A0<MEMO>SALDO ANTERIOR</STMTTRN>`);
    expect(declaredEncoding(SGML_HEADER)).toBe("windows-1252");
    const ofx = parseOfx(latin1(file));
    expect(ofx.kind).toBe("bank");
    expect(ofx.encoding).toBe("windows-1252");
    expect(ofx.currency).toBe("BRL");
    expect(ofx.start).toBe("2026-11-01");
    expect(ofx.skipped).toBe(1);
    expect(ofx.lines.map((l) => [l.date, l.amount_cents, l.description, l.fitid])).toEqual([
      ["2026-11-03", -4590, "PADARIA SÃO JOÃO", "A1"],
      ["2026-11-05", 250000, "SALARIO EMPRESA FICTICIA", "A2"],
    ]);
  });

  it("reads an OFX 1.x file whose transactions are not closed at all", () => {
    const file = bankSgml(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-10.00<FITID>B1<MEMO>CAFE UM
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-20.00<FITID>B2<MEMO>CAFE DOIS`);
    const ofx = parseOfx(enc(file));
    expect(ofx.lines.map((l) => [l.description, l.amount_cents])).toEqual([
      ["CAFE UM", -1000],
      ["CAFE DOIS", -2000],
    ]);
  });

  it("reads an OFX 2.x (XML) credit card statement in UTF-8 with entities", () => {
    const file = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>BRL</CURDEF>
<BANKTRANLIST><DTSTART>20261010000000[-3:BRT]</DTSTART><DTEND>20261109000000[-3:BRT]</DTEND>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261012000000[-3:BRT]</DTPOSTED><TRNAMT>-89.90</TRNAMT><FITID>uuid-1</FITID><MEMO>Café &amp; Cia</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260815000000[-3:BRT]</DTPOSTED><TRNAMT>-120.00</TRNAMT><FITID>uuid-2</FITID><MEMO>Loja Exemplo - Parcela 3/10</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261020000000[-3:BRT]</DTPOSTED><TRNAMT>1500.00</TRNAMT><FITID>uuid-3</FITID><MEMO>Pagamento recebido</MEMO></STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const ofx = parseOfx(enc(file));
    expect(ofx.kind).toBe("card");
    expect(ofx.encoding).toBe("utf-8");
    expect(ofx.lines.map((l) => l.description)).toEqual(["Café & Cia", "Loja Exemplo - Parcela 3/10", "Pagamento recebido"]);
    const rows = keyLines(ofx.lines, { card: true });
    expect(rows[1].installment).toEqual({ number: 3, total: 10 });
    expect(rows.map((r) => r.card_payment)).toEqual([false, false, true]);
  });

  it("signs amounts by TRNTYPE when the bank writes them all positive", () => {
    const file = bankSgml(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>45.90<FITID>C1<MEMO>MERCADO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261104<TRNAMT>100.00<FITID>C2<MEMO>PIX RECEBIDO</STMTTRN>`);
    expect(parseOfx(enc(file)).lines.map((l) => l.amount_cents)).toEqual([-4590, 10000]);
  });

  it("keeps the calendar day of DTPOSTED whatever the zone", () => {
    expect(ofxDate("20261105000000[0:GMT]")).toBe("2026-11-05");
    expect(ofxDate("20261105120000.000[-03:EST]")).toBe("2026-11-05");
    expect(ofxDate("20261331")).toBeNull();
  });

  it("refuses a file that is not OFX", () => {
    expect(() => parseOfx(enc("data;valor\n01/01/2026;10"))).toThrow(/OFX/);
  });
});

describe("keyLines", () => {
  const line = (over: Partial<StatementLine>): StatementLine => ({ line: 1, date: "2026-11-03", description: "CAFE", amount_cents: -500, fitid: null, ...over });

  it("uses the FITID when unique, a hash with the occurrence otherwise", () => {
    const rows = keyLines([line({ fitid: "X1" }), line({ fitid: "DUP" }), line({ fitid: "DUP" }), line({}), line({})], { card: false });
    expect(rows[0].import_key).toBe("f:X1");
    expect(rows[1].import_key).toMatch(/^h:.+:0$/);
    expect(rows[2].import_key).toMatch(/^h:.+:1$/);
    expect(rows[3].import_key).toMatch(/:2$/);
    expect(new Set(rows.map((r) => r.import_key)).size).toBe(5);
  });

  it("gives the same keys to the same file twice", () => {
    const lines = [line({ description: "Padaria  Sol" }), line({ description: "Padaria Sol", amount_cents: -700 })];
    expect(keyLines(lines, { card: false }).map((r) => r.import_key)).toEqual(keyLines(lines, { card: false }).map((r) => r.import_key));
  });
});

describe("CSV", () => {
  it("splits quoted fields with delimiters, doubled quotes and line breaks inside", () => {
    expect(splitCsv('a;"b;c";"d ""e"""\r\n"x\ny";2\n\n', ";")).toEqual([
      ["a", "b;c", 'd "e"'],
      ["x\ny", "2"],
    ]);
  });

  it("detects the delimiter", () => {
    expect(detectDelimiter("Data;Descrição;Valor\n01/11/2026;Padaria;-1,50\n")).toBe(";");
    expect(detectDelimiter('date,title,amount\n2026-11-01,"Padaria, Sol",1.50\n')).toBe(",");
  });

  it("guesses a pt-BR bank export with a preamble, then reads it", () => {
    const text = "Extrato Conta Corrente\nPeríodo;01/11/2026 a 30/11/2026\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n03/11/2026;Pix enviado;Fulano de Tal;-1.234,56;100,00\n04/11/2026;Pix recebido;Beltrana;250,00;350,00\n04/11/2026;Saldo do dia;;0,00;350,00\n";
    const csv = readCsv(latin1(text));
    const mapping = guessMapping(csv.rows, csv.delimiter);
    expect(mapping).toMatchObject({ delimiter: ";", skip: 2, header: true, date: 0, description: 2, amount_mode: "single", amount: 3, date_format: "dmy", decimal: "comma" });
    expect(mappingProblem(mapping, 5)).toBeNull();
    const result = applyMapping(csv.rows, mapping);
    expect(result.lines.map((l) => [l.date, l.description, l.amount_cents])).toEqual([
      ["2026-11-03", "Fulano de Tal", -123456],
      ["2026-11-04", "Beltrana", 25000],
    ]);
    expect(result.skipped).toBe(1);
  });

  it("guesses a card export with ISO dates and dot decimals, and inverts purchases listed as positive", () => {
    const text = 'date,title,amount\n2026-11-02,"Mercado, Centro",52.30\n2026-11-03,Pagamento recebido,-500.00\n';
    const csv = readCsv(enc(text));
    const mapping = guessMapping(csv.rows, csv.delimiter);
    expect(mapping).toMatchObject({ delimiter: ",", header: true, date: 0, description: 1, amount: 2, date_format: "ymd", decimal: "dot" });
    const lines = applyMapping(csv.rows, { ...mapping, invert: true }).lines;
    expect(lines.map((l) => l.amount_cents)).toEqual([-5230, 50000]);
  });

  it("reads debit and credit columns and reports unreadable lines", () => {
    const text = "Data;Descrição;Débito;Crédito\n01/11/2026;Conta de luz;120,00;\n02/11/2026;Reembolso;;30,00\nontem;Quebrado;1,00;\n";
    const csv = readCsv(enc(text));
    const mapping = guessMapping(csv.rows, csv.delimiter);
    expect(mapping).toMatchObject({ amount_mode: "split", debit: 2, credit: 3 });
    const result = applyMapping(csv.rows, mapping);
    expect(result.lines.map((l) => l.amount_cents)).toEqual([-12000, 3000]);
    expect(result.invalid).toEqual([{ line: 4, reason: "Data não reconhecida" }]);
  });

  it("refuses a mapping that points outside the table", () => {
    const mapping = guessMapping([["01/11/2026", "x", "1,00"]], ";");
    expect(mappingProblem({ ...mapping, amount: 9 }, 3)).toMatch(/valor/);
  });
});

describe("findDuplicates", () => {
  const rows = keyLines(
    [
      { line: 1, date: "2026-11-03", description: "PADARIA SOL", amount_cents: -1500, fitid: "K1" },
      { line: 2, date: "2026-11-05", description: "COMPRA CARTAO POSTO LUA", amount_cents: -20000, fitid: "K2" },
      { line: 3, date: "2026-11-05", description: "CAFE", amount_cents: -500, fitid: "K3" },
      { line: 4, date: "2026-11-05", description: "CAFE", amount_cents: -500, fitid: "K4" },
      { line: 5, date: "2026-11-09", description: "MERCADO", amount_cents: -3000, fitid: "K5" },
    ],
    { card: false },
  );

  it("finds keys imported before and similar lançamentos within two days, each one once", () => {
    const existing = [
      { id: 1, date: "2026-11-03", purchase_date: "2026-11-03", amount_cents: -1500, description: "PADARIA SOL", import_key: "f:K1" },
      { id: 2, date: "2026-11-07", purchase_date: "2026-11-07", amount_cents: -20000, description: "Posto Lua", import_key: null },
      { id: 3, date: "2026-11-05", purchase_date: "2026-11-05", amount_cents: -500, description: "Café", import_key: null },
      { id: 4, date: "2026-11-01", purchase_date: "2026-11-01", amount_cents: -3000, description: "Mercado", import_key: null },
    ];
    expect(findDuplicates(rows, existing)).toEqual([
      { reason: "key", transaction_id: 1 },
      { reason: "similar", transaction_id: 2 },
      { reason: "similar", transaction_id: 3 },
      null,
      null,
    ]);
  });
});

describe("suggestCategories", () => {
  it("picks the most frequent category of similar past descriptions, of the same direction", () => {
    const history = [
      { description: "Padaria Sol", amount_cents: -1000, category_id: 7 },
      { description: "PADARIA SOL LTDA", amount_cents: -1200, category_id: 7 },
      { description: "Padaria Sol", amount_cents: -900, category_id: 8 },
      { description: "Salário Empresa", amount_cents: 500000, category_id: 20 },
      { description: "Posto Lua", amount_cents: -5000, category_id: 99 },
    ];
    const allowed = (id: number, income: boolean) => (income ? id === 20 : [7, 8].includes(id));
    expect(
      suggestCategories(
        [
          { description: "COMPRA CARTAO PADARIA SOL 0123", amount_cents: -1500 },
          { description: "SALARIO EMPRESA FICTICIA", amount_cents: 600000 },
          { description: "SALARIO EMPRESA", amount_cents: -100 },
          { description: "POSTO LUA", amount_cents: -100 },
          { description: "Desconhecido", amount_cents: -100 },
        ],
        history,
        allowed,
      ),
    ).toEqual([7, 20, null, null, null]);
  });
});
