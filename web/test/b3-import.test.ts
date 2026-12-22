import { describe, expect, it } from "vitest";
import { cellDate, cellNumber, csvGrid, encodeFile, parseSheet, parseWorkbook, type Cell, type ParsedFile } from "@/domain/import/b3";
import { assetOutcome, assetWarnings, type PlannedAsset, type PlannedMove } from "@/domain/import/b3-plan";

// Synthetic files only: made-up institutions, dates and values, shaped like the B3 exports.

const BROKER = "CORRETORA EXEMPLO S/A";
const MOVEMENT_HEADER = ["Entrada/Saída", "Data", "Movimentação", "Produto", "Instituição", "Quantidade", "Preço unitário", "Valor da Operação"];
const TRADE_HEADER = ["Data do Negócio", "Tipo de Movimentação", "Mercado", "Prazo/Vencimento", "Instituição", "Código de Negociação", "Quantidade", "Preço", "Valor"];

const mv = (direction: "Credito" | "Debito", date: string, type: string, product: string, quantity: Cell, price: Cell, total: Cell, institution = BROKER): Cell[] => [direction, date, type, product, institution, quantity, price, total];
const tr = (date: string, type: "Compra" | "Venda", code: string, quantity: number, price: number, market = "Mercado à Vista", institution = BROKER): Cell[] => [date, type, market, "-", institution, code, quantity, price, Math.round(quantity * price * 100) / 100];

const movement = (...rows: Cell[][]): ParsedFile => parseWorkbook("movimentacao.xlsx", [[MOVEMENT_HEADER, ...rows]])!;
const trades = (...rows: Cell[][]): ParsedFile => parseWorkbook("negociacao.xlsx", [[TRADE_HEADER, ...rows]])!;

describe("cells", () => {
  it("reads numbers in both writings and treats '-' as empty", () => {
    expect(cellNumber(1234.5)).toBe(1234.5);
    expect(cellNumber("1.234,56")).toBe(1234.56);
    expect(cellNumber("R$ 10,5")).toBe(10.5);
    expect(cellNumber("1234.56")).toBe(1234.56);
    expect(cellNumber("1.234.567")).toBe(1234567);
    expect(cellNumber("-")).toBeNull();
    expect(cellNumber("")).toBeNull();
    expect(cellNumber("abc")).toBeNull();
    expect(cellNumber(-12)).toBe(12);
  });

  it("reads dates as text, date cells and Excel day numbers", () => {
    expect(cellDate("05/03/2024")).toBe("2024-03-05");
    expect(cellDate("2024-03-05")).toBe("2024-03-05");
    expect(cellDate(new Date(Date.UTC(2024, 2, 5)))).toBe("2024-03-05");
    expect(cellDate(45356)).toBe("2024-03-05");
    expect(cellDate("31/02/2024")).toBeNull();
    expect(cellDate("ontem")).toBeNull();
  });
});

describe("layouts", () => {
  it("reads the Movimentação, skipping lines without a date or a direction", () => {
    const f = parseSheet([
      ["Extrato de movimentação"],
      [],
      MOVEMENT_HEADER,
      mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROLEO BRASILEIRO S/A PETROBRAS", 100, 30, 3000),
      mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROLEO BRASILEIRO S/A PETROBRAS", 100, 0.5, 50),
      ["Total", "", "", "", "", "", "", ""],
    ])!;
    expect(f.layout).toBe("movement");
    expect(f.rows).toHaveLength(2);
    expect(f.skipped).toBe(1);
    expect(f.rows[0]).toMatchObject({ line: 4, date: "2022-01-10", direction: "in", quantity: 100, price: 30, total_cents: 300000 });
  });

  it("reads the Negociação and the Posição", () => {
    expect(trades(tr("10/01/2022", "Compra", "PETR4F", 7, 30)).rows[0]).toMatchObject({ source: "trade", product: "PETR4F", direction: "in", total_cents: 21000 });
    const position = parseWorkbook("posicao.xlsx", [
      [["Produto", "Instituição", "Conta", "Código de Negociação", "Quantidade"], ["PETR4 - PETROBRAS", BROKER, "1", "PETR4", 100]],
      [["Produto", "Instituição", "Código ISIN", "Quantidade"], ["Tesouro Selic 2029", BROKER, "BRSTN", 1.5]],
    ])!;
    expect(position.layout).toBe("position");
    expect(position.positions.map((p) => [p.product, p.quantity])).toEqual([
      ["PETR4", 100],
      ["Tesouro Selic 2029", 1.5],
    ]);
  });

  it("skips Posição rows with no quantity or no product, and keeps doubled quotes in a CSV cell", () => {
    const position = parseWorkbook("posicao.xlsx", [[["Produto", "Instituição", "Código de Negociação", "Quantidade"], ["PETR4 - PETROBRAS", BROKER, "PETR4", 100], ["VALE3 - VALE", BROKER, "VALE3", "-"], ["", BROKER, "-", 5]]])!;
    expect(position.positions.map((p) => p.product)).toEqual(["PETR4"]);
    expect(position.skipped).toBe(2);
    expect(csvGrid('a;"b ""c"" d"\n')).toEqual([["a", 'b "c" d']]);
  });

  it("reads a plain CSV with ; or , and Brazilian numbers", () => {
    const semicolon = parseSheet(csvGrid('data;ticker;tipo;quantidade;preco;total\n10/01/2022;PETR4;compra;10;"30,50";305,00\n20/01/2022;PETR4;JCP;;;12,34\n'))!;
    expect(semicolon.layout).toBe("csv");
    expect(semicolon.rows.map((r) => [r.type, r.direction, r.total_cents])).toEqual([
      ["Compra", "in", 30500],
      ["Juros Sobre Capital Próprio", "in", 1234],
    ]);
    const comma = parseSheet(csvGrid("date,ticker,type,quantity,price,total\r\n2022-01-10,HGLG11,venda,2,160.5,321\r\n"))!;
    expect(comma.rows[0]).toMatchObject({ date: "2022-01-10", direction: "out", quantity: 2, price: 160.5, total_cents: 32100 });
  });

  it("knows nothing of other spreadsheets", () => {
    expect(parseSheet([["Nome", "Valor"], ["x", 1]])).toBeNull();
    expect(parseWorkbook("x.xlsx", [[["a"]]])).toBeNull();
  });
});

describe("wire format", () => {
  it("sends each text once and the rows as plain lists", () => {
    const f = movement(mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000), mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50));
    const wire = encodeFile(f);
    expect(wire).toMatchObject({ name: "movimentacao.xlsx", layout: "movement", skipped: 0 });
    expect(wire.texts.filter((t) => t === "PETR4 - PETROBRAS")).toHaveLength(1);
    expect(wire.rows).toHaveLength(2);
    expect(wire.rows[0].slice(0, 2)).toEqual([f.rows[0].line, "2022-01-10"]);
    expect(JSON.parse(JSON.stringify(wire))).toEqual(wire);
  });
});

let seq = 0;
const move = (kind: PlannedMove["kind"], date: string, quantity: number | null, amount_cents: number, patch: Partial<PlannedMove> = {}): PlannedMove => ({
  key: `k${++seq}`, kind, label: kind, date, quantity, price: null, amount_cents, source: "movement", file: 0, line: seq, ends: false, duplicate: null, ...patch,
});
const asset = (moves: PlannedMove[], patch: Partial<PlannedAsset> = {}): PlannedAsset => ({
  key: "PETR4", class: "stock", symbol: "PETR4", name: "Petrobras", product: null, terms: null, note: null, investment_id: null, existing: [], moves, notes: [], blocked: {}, b3_quantity: null, ...patch,
});
const all = (a: PlannedAsset) => new Set(a.moves.map((m) => m.key));

describe("result of an asset (the preview)", () => {
  it("adds the buys, the sells and the proventos of the selected rows", () => {
    const a = asset([move("buy", "2022-01-10", 100, 300000), move("dividend", "2022-02-15", null, 5000), move("dividend", "2022-03-15", null, 2000), move("sell", "2022-04-10", 40, 140000)]);
    expect(assetOutcome(a, all(a))).toMatchObject({ quantity: 60, cost_cents: 180000, average_price: 30, dividends_cents: 7000, count: 4, problems: {} });
  });

  it("counts only what was selected", () => {
    const a = asset([move("buy", "2022-01-10", 100, 300000), move("buy", "2022-02-10", 50, 160000)]);
    expect(assetOutcome(a, new Set([a.moves[0].key]))).toMatchObject({ quantity: 100, cost_cents: 300000, count: 1 });
  });

  it("refuses a sell with nothing bought before, with a suggestion", () => {
    const a = asset([move("sell", "2022-04-10", 40, 140000), move("buy", "2022-05-10", 10, 30000)]);
    const out = assetOutcome(a, all(a));
    expect(out.problems[a.moves[0].key]).toMatch(/Venda de 40 PETR4 em 10\/04\/2022 sem compra anterior no arquivo\. Envie a Movimentação/);
    expect(out.quantity).toBe(10);
  });

  it("needs a buy to create an investment", () => {
    const a = asset([move("dividend", "2022-02-15", null, 1000)]);
    const out = assetOutcome(a, all(a));
    expect(Object.values(out.problems)[0]).toMatch(/precisa de uma compra/);
    expect(out.count).toBe(0);
  });

  it("restates the quantities before a split or bonus, keeping the cost", () => {
    const a = asset([
      move("buy", "2022-01-10", 100, 300000),
      move("sell", "2022-02-10", 20, 62000),
      move("adjust", "2022-03-01", 80, 0),
      move("adjust", "2022-04-01", 16, 0),
      move("sell", "2022-05-10", 176, 352000),
    ]);
    const out = assetOutcome(a, all(a));
    expect(out.problems).toEqual({});
    // 100 bought, 20 sold, 80 doubled to 160, 10% bonus to 176, all sold.
    expect(out.order.map((o) => o.quantity)).toEqual([220, 44, 176]);
    expect(Object.values(out.factors)).toEqual([2, 1.1]);
    expect(out.order.at(-1)!.closes).toBe(true);
    expect(out.quantity).toBe(0);
  });

  it("does not restate moves that were already in Plannu", () => {
    const a = asset([move("adjust", "2022-03-01", 10, 0)], { investment_id: "7", existing: [{ kind: "buy", date: "2021-01-10", quantity: 10, amount_cents: 30000, import_key: null }] });
    expect(Object.values(assetOutcome(a, all(a)).problems)[0]).toMatch(/Ajuste essa quantidade à mão/);
  });

  it("refuses trades before a sell already in Plannu", () => {
    const a = asset([move("buy", "2022-01-10", 10, 30000)], { investment_id: "7", existing: [{ kind: "sell", date: "2022-06-01", quantity: 5, amount_cents: 20000, import_key: null }] });
    expect(Object.values(assetOutcome(a, all(a)).problems)[0]).toMatch(/Já existe uma venda de PETR4/);
  });

  it("treats Tesouro as renda fixa, with the vencimento taking everything", () => {
    const a = asset([move("buy", "2022-01-10", 1.5, 16500), move("sell", "2025-03-01", 1.5, 21000, { ends: true })], { key: "fixed:tesouro selic 2025", class: "fixed", symbol: null, name: "Tesouro Selic 2025" });
    const out = assetOutcome(a, all(a));
    expect(out.problems).toEqual({});
    expect(out.order.map((o) => [o.quantity, o.closes])).toEqual([
      [null, false],
      [null, true],
    ]);
  });
});

describe("redemption of renda fixa without a deposit", () => {
  it("is refused, with a suggestion", () => {
    const a = asset([move("sell", "2025-03-01", null, 21000)], { key: "fixed:cdb", class: "fixed", symbol: null, name: "CDB Exemplo", investment_id: "9" });
    const out = assetOutcome(a, all(a));
    expect(out.problems[a.moves[0].key]).toMatch(/Resgate de CDB Exemplo em 01\/03\/2025 sem aplicação anterior/);
  });
});

describe("warnings of an asset", () => {
  it("lists the notes worth a warning and the rows left out at first, each text once", () => {
    const note = (text: string, warn: boolean) => ({ file: 0, line: 1, date: "2022-01-10" as const, label: "Nota", text, warn });
    const a = asset([move("buy", "2022-01-10", 10, 30000)], { notes: [note("Direito de subscrição.", true), note("Atualização.", false), note("Direito de subscrição.", true)], blocked: { x: "Já importado." } });
    expect(assetWarnings(a)).toEqual(["Direito de subscrição.", "Já importado."]);
  });
});

describe("xlsx files", () => {
  it("reads every sheet of a workbook with the spreadsheet library", async () => {
    const { xlsx } = await import("./xlsx");
    const { readImportFile } = await import("@/features/investments/import/read-files");
    const bytes = xlsx([
      { name: "Ações", rows: [["Produto", "Instituição", "Código de Negociação", "Quantidade"], ["PETR4 - PETROBRAS", BROKER, "PETR4", 100]] },
      { name: "Tesouro Direto", rows: [["Produto", "Instituição", "Quantidade"], ["Tesouro Selic 2029", BROKER, 1.5]] },
    ]);
    const file = new File([bytes as BlobPart], "posicao.xlsx");
    const parsed = await readImportFile(file);
    expect(parsed.layout).toBe("position");
    expect(parsed.positions.map((p) => p.quantity)).toEqual([100, 1.5]);

    const movementFile = new File([xlsx([{ name: "Movimentação", rows: [MOVEMENT_HEADER, ["Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", BROKER, 100, 30, 3000]] }]) as BlobPart], "mov.xlsx");
    expect((await readImportFile(movementFile)).rows[0]).toMatchObject({ date: "2022-01-10", quantity: 100, total_cents: 300000 });
    await expect(readImportFile(new File(["x"], "a.xls"))).rejects.toThrow(/salve como .xlsx/);
    await expect(readImportFile(new File(["a,b\n1,2"], "a.csv"))).rejects.toThrow(/não parece/);
  });
});
