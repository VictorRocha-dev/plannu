import { describe, expect, it } from "vitest";
import { applyMapping, columnNames, detectDelimiter, guessMapping, mappingProblem, readCsv, splitCsv, type CsvMapping } from "@/domain/import/statement-csv";
import { isOfx } from "@/domain/import/ofx";
import { isBalanceLine, statementTotals } from "@/domain/import/statement";
import { decodeBytes, parseAmountCents, parseDateText } from "@/domain/import/statement-text";

// Every fixture is synthetic: made-up banks, people and stores.

const enc = (text: string) => new TextEncoder().encode(text);
/** Latin-1 bytes of a string (only for characters below 256). */
const latin1 = (text: string) => Uint8Array.from([...text].map((ch) => ch.charCodeAt(0)));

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

  it("decodes UTF-8 and windows-1252, trusting the bytes over a wrong declaration", () => {
    expect(decodeBytes(latin1("Padaria São João"), "windows-1252").text).toBe("Padaria São João");
    expect(decodeBytes(enc("Padaria São João"), "windows-1252")).toEqual({ text: "Padaria São João", encoding: "utf-8" });
    expect(decodeBytes(latin1("Padaria São João"), "utf-8")).toEqual({ text: "Padaria São João", encoding: "windows-1252" });
    expect(decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("Ação")])).text).toBe("Ação");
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


describe("what the import dialog needs", () => {
  it("recognises an OFX file by its header, whatever the version", () => {
    expect(isOfx(enc("OFXHEADER:100\r\nDATA:OFXSGML\r\n"))).toBe(true);
    expect(isOfx(enc('<?xml version="1.0"?><OFX><SIGNONMSGSRSV1/></OFX>'))).toBe(true);
    expect(isOfx(enc("Data;Descrição;Valor\n01/12/2026;Mercado;-10,00"))).toBe(false);
  });

  it("totals what comes in and what goes out, and counts the rows", () => {
    expect(statementTotals([{ amount_cents: 1000 }, { amount_cents: -250 }, { amount_cents: -750 }])).toEqual({ count: 3, income_cents: 1000, expense_cents: -1000 });
    expect(statementTotals([])).toEqual({ count: 0, income_cents: 0, expense_cents: 0 });
  });

  it("takes balance lines and zero amounts for what they are", () => {
    expect(isBalanceLine("SALDO ANTERIOR", -100)).toBe(true);
    expect(isBalanceLine("Saldo do dia", 100)).toBe(true);
    expect(isBalanceLine("Mercado", 0)).toBe(true);
    expect(isBalanceLine("Mercado", -100)).toBe(false);
  });

  it("names the columns by the header, or by their position when there is none", () => {
    const rows = [["Data", "Descrição", ""], ["01/12/2026", "Mercado", "-10,00"]];
    expect(columnNames(rows, { skip: 0, header: true })).toEqual(["Data", "Descrição", "Coluna 3"]);
    expect(columnNames(rows, { skip: 0, header: false })).toEqual(["Coluna 1", "Coluna 2", "Coluna 3"]);
  });

  it("keeps doubled quotes inside a quoted field", () => {
    expect(splitCsv('01/12/2026;"Loja ""Sol"";Norte";-10,00\n', ";")).toEqual([["01/12/2026", 'Loja "Sol";Norte', "-10,00"]]);
  });

  it("reports an unreadable amount, leaves out footers and fills a missing description", () => {
    const m = { delimiter: ";", skip: 0, header: true, date: 0, description: 1, amount_mode: "single", amount: 2, debit: null, credit: null, date_format: "dmy", decimal: "comma", invert: false } satisfies CsvMapping;
    const result = applyMapping(
      [["Data", "Descrição", "Valor"], ["01/12/2026", "Mercado", "abc"], ["02/12/2026", "", "-5,00"], ["", "Total", ""], ["xx", "Linha estranha", "-1,00"]],
      m,
    );
    expect(result.invalid).toEqual([{ line: 2, reason: "Valor não reconhecido" }, { line: 5, reason: "Data não reconhecida" }]);
    expect(result.lines).toEqual([{ line: 3, date: "2026-12-02", description: "Sem descrição", amount_cents: -500, fitid: null }]);
    expect(result.skipped).toBe(1);
  });
});
