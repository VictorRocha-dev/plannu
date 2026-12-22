// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { describe, expect, it } from "vitest";
import {
  cellDate,
  cellNumber,
  classify,
  csvGrid,
  decodeFiles,
  encodeFile,
  guessAsset,
  ImportFormatError,
  parseSheet,
  parseWorkbook,
  rowKeys,
  tickerOf,
  type Cell,
  type ListedAsset,
  type ParsedFile,
} from "@/domain/import/b3";
import { assetOutcome, buildPlan, type ExistingInvestment, type PlanContext } from "@/domain/import/b3-plan";

// Synthetic files only: made-up institutions, dates and values, shaped like the B3 exports.

const BROKER = "CORRETORA EXEMPLO S/A";
const MOVEMENT_HEADER = ["Entrada/Saída", "Data", "Movimentação", "Produto", "Instituição", "Quantidade", "Preço unitário", "Valor da Operação"];
const TRADE_HEADER = ["Data do Negócio", "Tipo de Movimentação", "Mercado", "Prazo/Vencimento", "Instituição", "Código de Negociação", "Quantidade", "Preço", "Valor"];

const mv = (direction: "Credito" | "Debito", date: string, type: string, product: string, quantity: Cell, price: Cell, total: Cell, institution = BROKER): Cell[] => [direction, date, type, product, institution, quantity, price, total];
const tr = (date: string, type: "Compra" | "Venda", code: string, quantity: number, price: number, market = "Mercado à Vista", institution = BROKER): Cell[] => [date, type, market, "-", institution, code, quantity, price, Math.round(quantity * price * 100) / 100];

const movement = (...rows: Cell[][]): ParsedFile => parseWorkbook("movimentacao.xlsx", [[MOVEMENT_HEADER, ...rows]])!;
const trades = (...rows: Cell[][]): ParsedFile => parseWorkbook("negociacao.xlsx", [[TRADE_HEADER, ...rows]])!;

const LIST = new Map<string, ListedAsset>([
  ["PETR4", { class: "stock", name: "Petrobras" }],
  ["HGLG11", { class: "fii", name: "CSHG Logística" }],
  ["BOVA11", { class: "etf", name: "iShares Ibovespa" }],
]);
const ctx = (patch: Partial<PlanContext> = {}): PlanContext => ({ list: LIST, existing: [], imported: new Set(), ...patch });
const plan = (files: ParsedFile[], patch: Partial<PlanContext> = {}) => buildPlan(files, ctx(patch));
const assetOf = (p: ReturnType<typeof plan>, key: string) => p.assets.find((a) => a.key === key)!;
const outcomeOf = (p: ReturnType<typeof plan>, key: string) => assetOutcome(assetOf(p, key), new Set(p.selected));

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

describe("meaning", () => {
  it("classifies the B3 types", () => {
    const c = (type: string, direction: "in" | "out" = "in") => classify({ source: "movement", type, direction, market: "" }).kind;
    expect(c("Transferência - Liquidação")).toBe("buy");
    expect(c("Transferência - Liquidação", "out")).toBe("sell");
    expect(c("Transferência")).toBe("transfer");
    expect(c("Rendimento")).toBe("income");
    expect(c("Juros Sobre Capital Próprio")).toBe("income");
    expect(c("Dividendo", "out")).toBe("ignored");
    expect(c("Bonificação em Ativos")).toBe("adjust");
    expect(c("Desdobro")).toBe("adjust");
    expect(c("Grupamento", "out")).toBe("adjust");
    expect(c("Fração em Ativos", "out")).toBe("adjust");
    expect(c("Leilão de Fração")).toBe("fraction_sale");
    expect(c("Atualização")).toBe("update");
    expect(c("Direito de Subscrição")).toBe("rights");
    expect(c("Cessão de Direitos - Solicitada", "out")).toBe("rights");
    expect(c("Vencimento", "out")).toBe("redemption");
    expect(c("Empréstimo")).toBe("ignored");
    expect(classify({ source: "trade", type: "Compra", direction: "in", market: "Opção de Compra" }).kind).toBe("ignored");
  });

  it("finds the paper in the product and drops the F of the fractional market", () => {
    expect(tickerOf("PETR4 - PETROLEO BRASILEIRO S/A")).toBe("PETR4");
    expect(tickerOf("PETR4F")).toBe("PETR4");
    expect(tickerOf("HGLG11 - CSHG LOGISTICA FII")).toBe("HGLG11");
    expect(tickerOf("Tesouro Selic 2029")).toBeNull();
    expect(tickerOf("CDB - BANCO EXEMPLO")).toBeNull();
  });

  it("maps a product to a kind: the list first, then the code and the name", () => {
    expect(guessAsset("BOVA11 - ISHARES", LIST)).toMatchObject({ class: "etf", sure: true, name: "iShares Ibovespa" });
    expect(guessAsset("AAPL34 - APPLE INC", LIST)).toMatchObject({ class: "bdr", sure: true });
    expect(guessAsset("XPTO11 - XPTO FUNDO DE INVESTIMENTO IMOBILIARIO FII", LIST)).toMatchObject({ class: "fii", sure: false });
    expect(guessAsset("ABCD11 - ISHARES ALGUM FUNDO DE INDICE", LIST)).toMatchObject({ class: "etf" });
    expect(guessAsset("UNIT11 - EMPRESA S.A.", LIST)).toMatchObject({ class: "stock", sure: false });
    expect(guessAsset("VALE3 - VALE S.A.", LIST)).toMatchObject({ class: "stock", sure: true, name: "VALE S.A." });
    expect(guessAsset("Tesouro Selic 2029", LIST)).toMatchObject({ class: "fixed", product: "treasury", terms: { index: "selic", rate: 1, maturity: null }, note: null });
    expect(guessAsset("Tesouro IPCA+ 2035", LIST)).toMatchObject({ class: "fixed", terms: { index: "ipca" } });
    expect(guessAsset("CDB - BANCO EXEMPLO", LIST)).toMatchObject({ class: "fixed", product: "cdb", terms: { index: "cdi", rate: 1 } });
    expect(guessAsset("Algo desconhecido", LIST)).toBeNull();
  });
});

describe("keys", () => {
  it("are stable, tell equal rows apart and depend on the source", () => {
    const f = movement(
      mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50),
      mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50),
    );
    const [a, b] = rowKeys(f.rows);
    expect(a).not.toBe(b);
    expect(rowKeys(f.rows)).toEqual([a, b]);
    expect(a.startsWith("b3m:")).toBe(true);
    expect(a.length).toBeLessThanOrEqual(64);
  });
});

describe("wire format", () => {
  it("goes there and back", () => {
    const f = movement(mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000));
    const back = decodeFiles(JSON.parse(JSON.stringify([encodeFile(f)])), "2026-12-15");
    expect(back[0].rows).toEqual(f.rows);
  });

  it("refuses what does not have the shape, dates in the future and too many rows", () => {
    const f = encodeFile(movement(mv("Credito", "10/01/2022", "Compra", "PETR4 - PETROBRAS", 1, 1, 1)));
    expect(() => decodeFiles([], "2026-12-15")).toThrow(ImportFormatError);
    expect(() => decodeFiles([{ ...f, layout: "x" }], "2026-12-15")).toThrow(ImportFormatError);
    expect(() => decodeFiles([{ ...f, rows: [[1, "2022-01-10", 99, 0, 0, 0, 0, 1, 1, 1]] }], "2026-12-15")).toThrow(ImportFormatError);
    expect(() => decodeFiles([{ ...f, rows: [[1, "2027-01-10", 0, 0, 1, 2, 3, 1, 1, 1]] }], "2026-12-15")).toThrow(/futuro/);
    expect(() => decodeFiles([{ ...f, rows: [[1, "2022-01-10", 0, 0, 1, 2, 3, -1, 1, 1]] }], "2026-12-15")).toThrow(ImportFormatError);
    expect(() => decodeFiles([{ ...f, rows: Array.from({ length: 20_001 }, () => f.rows[0]) }], "2026-12-15")).toThrow(/linhas/);
  });
});

describe("plan", () => {
  it("turns buys, sells and proventos into moves, with the result of the asset", () => {
    const p = plan([
      movement(
        mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000),
        mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50),
        mv("Credito", "15/03/2022", "Juros Sobre Capital Próprio", "PETR4 - PETROBRAS", 100, 0.2, 20),
        mv("Debito", "10/04/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 40, 35, 1400),
      ),
    ]);
    const petr = assetOf(p, "PETR4");
    expect(petr).toMatchObject({ class: "stock", name: "Petrobras", investment_id: null });
    expect(petr.moves.map((m) => [m.kind, m.label, m.quantity, m.amount_cents])).toEqual([
      ["buy", "Compra", 100, 300000],
      ["dividend", "Dividendo", null, 5000],
      ["dividend", "JCP", null, 2000],
      ["sell", "Venda", 40, 140000],
    ]);
    const out = outcomeOf(p, "PETR4");
    expect(out).toMatchObject({ quantity: 60, cost_cents: 180000, average_price: 30, dividends_cents: 7000, count: 4, problems: {} });
  });

  it("leaves out a sell with nothing bought before, with a suggestion", () => {
    const p = plan([movement(mv("Debito", "10/04/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 40, 35, 1400), mv("Credito", "10/05/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 10, 30, 300))]);
    const petr = assetOf(p, "PETR4");
    expect(p.selected).toHaveLength(1);
    expect(Object.values(petr.blocked)[0]).toMatch(/Venda de 40 PETR4 em 10\/04\/2022 sem compra anterior no arquivo\. Envie a Movimentação/);
  });

  it("needs a buy to create an investment", () => {
    const p = plan([movement(mv("Credito", "15/02/2022", "Rendimento", "HGLG11 - CSHG", 10, 1, 10))]);
    expect(p.selected).toEqual([]);
    expect(Object.values(assetOf(p, "HGLG11").blocked)[0]).toMatch(/precisa de uma compra/);
  });

  it("restates the quantities before a split or bonus, keeping the cost", () => {
    const p = plan([
      movement(
        mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000),
        mv("Debito", "10/02/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 20, 31, 620),
        mv("Credito", "01/03/2022", "Desdobro", "PETR4 - PETROBRAS", 80, "-", "-"),
        mv("Credito", "01/04/2022", "Bonificação em Ativos", "PETR4 - PETROBRAS", 16, "-", "-"),
        mv("Debito", "10/05/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 176, 20, 3520),
      ),
    ]);
    const out = outcomeOf(p, "PETR4");
    expect(out.problems).toEqual({});
    // 100 bought, 20 sold, 80 doubled to 160, 10% bonus to 176, all sold.
    expect(out.order.map((o) => o.quantity)).toEqual([220, 44, 176]);
    expect(Object.values(out.factors)).toEqual([2, 1.1]);
    expect(out.order.at(-1)!.closes).toBe(true);
    expect(out.quantity).toBe(0);
  });

  it("does not restate moves that were already in Plannu", () => {
    const existing: ExistingInvestment[] = [{ id: 7, class: "stock", symbol: "PETR4", name: "Petrobras", moves: [{ kind: "buy", date: "2021-01-10", quantity: 10, amount_cents: 30000, import_key: null }] }];
    const p = plan([movement(mv("Credito", "01/03/2022", "Desdobro", "PETR4 - PETROBRAS", 10, "-", "-"))], { existing });
    expect(assetOf(p, "PETR4").investment_id).toBe(7);
    expect(Object.values(assetOf(p, "PETR4").blocked)[0]).toMatch(/Ajuste essa quantidade à mão/);
  });

  it("refuses trades before a sell already in Plannu", () => {
    const existing: ExistingInvestment[] = [
      {
        id: 7,
        class: "stock",
        symbol: "PETR4",
        name: "Petrobras",
        moves: [
          { kind: "buy", date: "2021-01-10", quantity: 10, amount_cents: 30000, import_key: null },
          { kind: "sell", date: "2023-01-10", quantity: 5, amount_cents: 20000, import_key: null },
        ],
      },
    ];
    const p = plan([movement(mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000), mv("Credito", "10/01/2024", "Transferência - Liquidação", "PETR4 - PETROBRAS", 1, 30, 30))], { existing });
    expect(p.selected).toHaveLength(1);
    expect(Object.values(assetOf(p, "PETR4").blocked)[0]).toMatch(/Já existe uma venda de PETR4 em 10\/01\/2023/);
  });

  it("treats Tesouro as renda fixa, with the vencimento taking everything", () => {
    const p = plan([
      movement(
        mv("Credito", "10/01/2022", "Compra", "Tesouro Selic 2025", 1.5, 11000, 16500),
        mv("Debito", "01/03/2025", "Vencimento", "Tesouro Selic 2025", 1.5, 14000, 21000),
      ),
    ]);
    const out = outcomeOf(p, "fixed:tesouro selic 2025");
    expect(out.problems).toEqual({});
    expect(out.order.map((o) => [o.quantity, o.closes])).toEqual([
      [null, false],
      [null, true],
    ]);
  });

  it("pairs transfers between institutions and warns about one side alone", () => {
    const p = plan([
      movement(
        mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000),
        mv("Debito", "10/06/2022", "Transferência", "PETR4 - PETROBRAS", 100, "-", "-"),
        mv("Credito", "11/06/2022", "Transferência", "PETR4 - PETROBRAS", 100, "-", "-", "OUTRA CORRETORA S/A"),
        mv("Credito", "11/06/2022", "Transferência", "BOVA11 - ISHARES", 5, "-", "-"),
      ),
    ]);
    expect(assetOf(p, "PETR4").notes.every((n) => !n.warn)).toBe(true);
    expect(assetOf(p, "BOVA11").notes[0]).toMatchObject({ warn: true, text: expect.stringMatching(/Chegaram 5 BOVA11/) });
    expect(p.warnings.some((w) => w.includes("mais de uma instituição"))).toBe(true);
  });

  it("notes rights, updates, options and unknown products without moves", () => {
    const p = plan([
      movement(
        mv("Credito", "10/01/2022", "Direito de Subscrição", "PETR12 - PETROBRAS DIREITO", 3, "-", "-"),
        mv("Credito", "10/01/2022", "Atualização", "PETR4 - PETROBRAS", 3, "-", "-"),
        mv("Credito", "10/01/2022", "Compra", "Coisa estranha", 3, 1, 3),
      ),
      trades(tr("10/01/2022", "Compra", "PETRA100", 100, 0.5, "Opção de Compra")),
    ]);
    expect(p.selected).toEqual([]);
    expect(p.others.map((n) => [n.text, n.warn])).toEqual([
      ["PETR12 - PETROBRAS DIREITO: Direitos de subscrição não entram na carteira. Se você subscreveu, as novas cotas aparecem em outra linha.", false],
      ["Produto não reconhecido: Coisa estranha.", true],
      ["PETRA100: opções, termo e futuro não entram na carteira.", false],
    ]);
    expect(p.assets.map((a) => a.key)).toEqual(["PETR4"]);
    expect(assetOf(p, "PETR4").notes[0].text).toMatch(/Atualização não importada/);
  });

  it("checks the result against the Posição", () => {
    const position = parseWorkbook("posicao.xlsx", [[["Produto", "Instituição", "Código de Negociação", "Quantidade"], ["PETR4 - PETROBRAS", BROKER, "PETR4", 100]]])!;
    const p = plan([movement(mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000)), position]);
    expect(assetOf(p, "PETR4").b3_quantity).toBe(100);
  });
});

describe("dedupe", () => {
  const liquidation = (date: string, quantity: number, total: number, direction: "Credito" | "Debito" = "Credito") => mv(direction, date, "Transferência - Liquidação", "PETR4 - PETROBRAS", quantity, total / quantity, total);

  it("lets the Negociação replace the Liquidações it covers, adding the fractional trades", () => {
    const p = plan([
      movement(liquidation("12/01/2022", 107, 3210), liquidation("20/05/2022", 50, 1500)),
      trades(tr("10/01/2022", "Compra", "PETR4", 100, 30), tr("10/01/2022", "Compra", "PETR4F", 7, 30)),
    ]);
    const petr = assetOf(p, "PETR4");
    expect(petr.moves.map((m) => [m.source, m.date, m.quantity])).toEqual([
      ["trade", "2022-01-10", 100],
      ["trade", "2022-01-10", 7],
      ["movement", "2022-05-20", 50],
    ]);
    expect(p.warnings.some((w) => w.startsWith("1 liquidação"))).toBe(true);
    expect(outcomeOf(p, "PETR4").quantity).toBe(157);
  });

  it("does not match a Liquidação of another side, quantity or too far from the trade", () => {
    const p = plan([movement(liquidation("25/01/2022", 100, 3000), liquidation("12/01/2022", 99, 2970)), trades(tr("10/01/2022", "Compra", "PETR4", 100, 30))]);
    expect(assetOf(p, "PETR4").moves).toHaveLength(3);
  });

  it("counts a row present in two files once", () => {
    const row = liquidation("12/01/2022", 100, 3000);
    const p = plan([movement(row), movement(row)]);
    expect(assetOf(p, "PETR4").moves).toHaveLength(1);
    expect(p.warnings.some((w) => w.includes("mais de um arquivo"))).toBe(true);
  });

  it("flags rows already imported, equal to a stored move, or a trade already stored as a Liquidação", () => {
    const f = movement(liquidation("12/01/2022", 100, 3000), mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50));
    const [buyKey] = rowKeys(f.rows);
    const existing: ExistingInvestment[] = [
      {
        id: 7,
        class: "stock",
        symbol: "PETR4",
        name: "Petrobras",
        moves: [
          { kind: "buy", date: "2022-01-12", quantity: 100, amount_cents: 300000, import_key: buyKey },
          { kind: "dividend", date: "2022-02-15", quantity: null, amount_cents: 5000, import_key: null },
        ],
      },
    ];
    const p = plan([f], { existing, imported: new Set([buyKey]) });
    expect(assetOf(p, "PETR4").moves.map((m) => m.duplicate)).toEqual(["Já importado antes.", "Igual a um movimento que já está no Plannu."]);
    expect(p.selected).toEqual([]);

    const later = plan([trades(tr("10/01/2022", "Compra", "PETR4", 60, 30), tr("10/01/2022", "Compra", "PETR4F", 40, 30))], { existing });
    expect(assetOf(later, "PETR4").moves.map((m) => m.duplicate)).toEqual(["Já importado pela Movimentação.", "Já importado pela Movimentação."]);
  });

  it("flags a Liquidação already stored through the Negociação", () => {
    const t = trades(tr("10/01/2022", "Compra", "PETR4", 100, 30));
    const [key] = rowKeys(t.rows);
    const existing: ExistingInvestment[] = [{ id: 7, class: "stock", symbol: "PETR4", name: "Petrobras", moves: [{ kind: "buy", date: "2022-01-10", quantity: 100, amount_cents: 300000, import_key: key }] }];
    const p = plan([movement(liquidation("12/01/2022", 100, 3000))], { existing });
    expect(assetOf(p, "PETR4").moves[0].duplicate).toBe("Já importado pela Negociação.");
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
