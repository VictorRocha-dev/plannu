import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseWorkbook, type Cell, type ParsedFile } from "@/domain/import/b3";
import { commitB3, previewB3, undoB3Batch } from "@/server/import/b3";
import { addMove, createInvestment, createInvestmentAccount, readPortfolio } from "@/server/investments";
import type { MarketDataProvider } from "@/server/market/types";
import { InputError } from "@/server/mutations";
import { createDb, migrate, sql, type DB, type Q } from "@/server/sql";

// Synthetic files only. Import as one batch through the existing rules, and its undo.

const TODAY = "2026-12-14";
const BROKER = "CORRETORA EXEMPLO S/A";
const HEADER = ["Entrada/Saída", "Data", "Movimentação", "Produto", "Instituição", "Quantidade", "Preço unitário", "Valor da Operação"];
const mv = (direction: "Credito" | "Debito", date: string, type: string, product: string, quantity: Cell, price: Cell, total: Cell): Cell[] => [direction, date, type, product, BROKER, quantity, price, total];
const movement = (...rows: Cell[][]): ParsedFile => parseWorkbook("movimentacao.xlsx", [[HEADER, ...rows]])!;

const FILE = movement(
  mv("Credito", "10/01/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100, 30, 3000),
  mv("Credito", "15/02/2022", "Dividendo", "PETR4 - PETROBRAS", 100, 0.5, 50),
  mv("Credito", "01/03/2022", "Desdobro", "PETR4 - PETROBRAS", 100, "-", "-"),
  mv("Debito", "10/04/2022", "Transferência - Liquidação", "PETR4 - PETROBRAS", 50, 20, 1000),
  mv("Credito", "10/01/2023", "Compra", "Tesouro Selic 2029", 1.2, 12000, 14400),
  mv("Credito", "20/01/2023", "Transferência - Liquidação", "HGLG11 - CSHG LOGISTICA FII", 10, 160, 1600),
  mv("Credito", "15/02/2023", "Rendimento", "HGLG11 - CSHG LOGISTICA FII", 10, 1.1, 11),
);

let db: DB;
let q: Q;
let broker: number;

const noMarket: MarketDataProvider = {
  listB3: async () => {
    throw new Error("offline");
  },
  searchCrypto: async () => [],
  quote: async () => {
    throw new Error("offline");
  },
  history: async () => {
    throw new Error("offline");
  },
  rates: async () => [],
};

const preview = (files: ParsedFile[] = [FILE]) => previewB3(q, files, broker);
const commit = async (files: ParsedFile[] = [FILE], selected?: string[]) => commitB3(q, files, broker, selected ?? (await preview(files)).selected, TODAY);
const count = async (table: string) => (await q.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))!.n;
const snapshot = async () => ({
  transactions: await q.all("SELECT * FROM transactions ORDER BY id"),
  investments: await q.all("SELECT * FROM investments ORDER BY id"),
  moves: await q.all("SELECT * FROM investment_moves ORDER BY id"),
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T15:00:00Z`) });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  broker = await createInvestmentAccount(q, { name: "Corretora", institution: null, color: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  db.close();
});

describe("preview", () => {
  it("proposes assets and saves nothing", async () => {
    const before = await snapshot();
    const plan = await previewB3(q, [FILE], broker, noMarket);
    expect(plan.assets.map((a) => [a.key, a.class])).toEqual([
      ["HGLG11", "fii"],
      ["PETR4", "stock"],
      ["fixed:tesouro selic 2029", "fixed"],
    ]);
    expect(plan.selected).toHaveLength(7);
    expect(await snapshot()).toEqual(before);
  });

  it("refuses an account that is not for investments", async () => {
    const checking = (await q.run("INSERT INTO accounts (name, kind) VALUES ('Banco', 'checking')")).lastInsertRowid;
    await expect(previewB3(q, [FILE], checking)).rejects.toThrow(InputError);
    await expect(previewB3(q, [FILE], "1" as unknown as number)).rejects.toThrow(InputError);
  });
});

describe("commit", () => {
  it("creates the investments and the moves as one batch, with past buys as Já investido", async () => {
    const result = await commit();
    expect(result).toMatchObject({ investments: 3, moves: 6, assets: 3, dividends_cents: 6100 });
    const batch = await q.get<{ kind: string; source: string; account_id: number }>("SELECT kind, source, account_id FROM import_batches WHERE id = ?", [result.batch_id]);
    expect(batch).toEqual({ kind: "investments", source: "b3", account_id: broker });
    const moves = await q.all<{ kind: string; quantity: number | null; import_batch_id: number; import_key: string }>("SELECT kind, quantity, import_batch_id, import_key FROM investment_moves ORDER BY date, id");
    expect(moves.every((m) => m.import_batch_id === result.batch_id && m.import_key)).toBe(true);
    // The split doubled the 100 bought: 200, 50 sold.
    expect(moves.filter((m) => m.kind !== "dividend").map((m) => m.quantity)).toEqual([200, 50, null, 10]);

    // No transfer: the buys are an adjustment of what the account already had; proventos are income in the account itself.
    const lancamentos = await q.all<{ type: string; investment_kind: string; account_id: number; amount_cents: number }>("SELECT type, investment_kind, account_id, amount_cents FROM transactions ORDER BY id");
    expect(lancamentos.some((t) => t.type === "transfer")).toBe(false);
    expect(lancamentos.filter((t) => t.investment_kind === "buy").map((t) => [t.type, t.amount_cents])).toEqual([
      ["adjustment", 160000],
      ["adjustment", 300000],
      ["adjustment", 1440000],
    ]);
    expect(lancamentos.filter((t) => t.investment_kind === "dividend").every((t) => t.type === "income" && t.account_id === broker)).toBe(true);

    const portfolio = (await readPortfolio(q, noMarket, TODAY))!;
    const petr = portfolio.holdings.find((h) => h.symbol === "PETR4")!;
    expect(petr).toMatchObject({ quantity: 150, cost_cents: 225000, dividends_cents: 5000, realized_cents: 100000 - 75000 });
  });

  it("brings nothing new the second time", async () => {
    await commit();
    const plan = await preview();
    expect(plan.selected).toEqual([]);
    expect(plan.assets.flatMap((a) => a.moves.filter((m) => m.kind !== "adjust").map((m) => m.duplicate))).toEqual(Array(6).fill("Já importado antes."));
    await expect(commit([FILE], [])).rejects.toThrow("Escolha pelo menos um movimento");
  });

  it("adds to an investment already there and keeps its rules", async () => {
    const id = await createInvestment(q, { account_id: broker, class: "stock", name: "Petrobras", symbol: "PETR4", product: null, terms: null }, { kind: "buy", date: "2024-01-10", quantity: 10, amount_cents: 30000, side: { type: "before" } }, TODAY);
    const file = movement(mv("Credito", "10/02/2024", "Transferência - Liquidação", "PETR4 - PETROBRAS", 5, 30, 150), mv("Debito", "10/03/2024", "Transferência - Liquidação", "PETR4 - PETROBRAS", 15, 40, 600));
    const result = await commit([file]);
    expect(result.investments).toBe(0);
    const portfolio = (await readPortfolio(q, noMarket, TODAY))!;
    expect(portfolio.holdings.find((h) => h.id === id)).toMatchObject({ quantity: 0, closed: true });
  });

  it("stops everything when a chosen row does not add up", async () => {
    const plan = await preview();
    const petr = plan.assets.find((a) => a.key === "PETR4")!;
    const buy = petr.moves.find((m) => m.kind === "buy")!.key;
    const before = await snapshot();
    await expect(commitB3(q, [FILE], broker, plan.selected.filter((k) => k !== buy), TODAY)).rejects.toThrow(/^PETR4: /);
    // The caller's transaction rolls back; here nothing was written before the check.
    expect(await snapshot()).toEqual(before);
  });

  it("ignores keys that are not in the files and refuses a bad selection", async () => {
    await expect(commitB3(q, [FILE], broker, ["nope"], TODAY)).rejects.toThrow("Escolha pelo menos um movimento");
    await expect(commitB3(q, [FILE], broker, "x", TODAY)).rejects.toThrow("Seleção inválida.");
  });
});

describe("undo", () => {
  it("puts everything back as it was", async () => {
    const before = await snapshot();
    const { batch_id } = await commit();
    expect(await undoB3Batch(q, batch_id)).toEqual({ moves: 6, investments: 3 });
    expect(await snapshot()).toEqual(before);
    expect(await count("import_batches")).toBe(0);
  });

  it("keeps an investment that had moves before the import", async () => {
    await createInvestment(q, { account_id: broker, class: "stock", name: "Petrobras", symbol: "PETR4", product: null, terms: null }, { kind: "buy", date: "2021-01-10", quantity: 10, amount_cents: 30000, side: { type: "before" } }, TODAY);
    const before = await snapshot();
    const file = movement(mv("Credito", "10/02/2024", "Transferência - Liquidação", "PETR4 - PETROBRAS", 5, 30, 150));
    const { batch_id } = await commit([file]);
    expect(await undoB3Batch(q, batch_id)).toEqual({ moves: 1, investments: 0 });
    expect(await snapshot()).toEqual(before);
  });

  it("refuses when a later sell depends on the imported buys", async () => {
    const { batch_id } = await commit();
    const hglg = (await q.get<{ id: number }>("SELECT id FROM investments WHERE symbol = 'HGLG11'"))!.id;
    await addMove(q, hglg, { kind: "sell", date: "2024-05-10", quantity: 5, amount_cents: 90000, side: { type: "here" } }, TODAY);
    await expect(undoB3Batch(q, batch_id)).rejects.toThrow("Exclua antes a venda de HGLG11 de 10/05/2024");
  });

  it("refuses when later moves would be left with no buy", async () => {
    const { batch_id } = await commit();
    const hglg = (await q.get<{ id: number }>("SELECT id FROM investments WHERE symbol = 'HGLG11'"))!.id;
    await addMove(q, hglg, { kind: "dividend", date: "2024-05-10", quantity: null, amount_cents: 1000, side: { type: "here" } }, TODAY);
    await expect(undoB3Batch(q, batch_id)).rejects.toThrow("HGLG11 tem movimentos registrados depois");
  });

  it("refuses an unknown batch", async () => {
    await expect(undoB3Batch(q, 999)).rejects.toThrow("Importação não encontrada.");
    await expect(undoB3Batch(q, "1")).rejects.toThrow("Importação não encontrada.");
  });
});

describe("splits imported again", () => {
  it("do not ask for a manual fix when their trades were already imported", async () => {
    await commit();
    const plan = await preview();
    const split = plan.assets.find((a) => a.key === "PETR4")!.moves.find((m) => m.kind === "adjust")!;
    expect(split.duplicate).toBe("Já considerado na importação anterior.");
    expect(plan.assets.every((a) => !Object.keys(a.blocked).length)).toBe(true);
  });
});
