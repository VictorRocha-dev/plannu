import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPortfolio } from "@/server/investments";
import { quoteKey } from "@/server/market/store";
import type { MarketDataProvider, Quote } from "@/server/market/types";
import { InputError } from "@/server/mutations";
import { createDb, migrate, MIGRATIONS, sql, type Q } from "@/server/sql";
import { addFavorite, deleteFolder, readWatchlist, removeFavorite, saveFolder, setFolders, type FavoriteInput } from "@/server/watchlist";

const TODAY = "2026-12-14";
const NOW = Date.parse(`${TODAY}T15:00:00Z`);
const MINUTE = 60_000;

let q: Q;
let provider: ReturnType<typeof fakeProvider>;

/** Every call that was not set up in the test fails: nothing here may reach the network. */
function fakeProvider() {
  const refuse = async (): Promise<never> => {
    throw new Error("Unexpected call");
  };
  return {
    listB3: vi.fn<MarketDataProvider["listB3"]>(refuse),
    searchCrypto: vi.fn<MarketDataProvider["searchCrypto"]>(refuse),
    quote: vi.fn<MarketDataProvider["quote"]>(refuse),
    history: vi.fn<MarketDataProvider["history"]>(refuse),
    rates: vi.fn<MarketDataProvider["rates"]>(refuse),
  };
}

const PETR4: FavoriteInput = { class: "stock", symbol: "PETR4", name: "Petrobras PN" };
const BTC: FavoriteInput = { class: "crypto", symbol: "BTC", name: "Bitcoin" };
const quote = (price: number, previous: number | null = null): Quote => ({ price, previous, at: `${TODAY}T15:00:00.000Z` });
const storeQuote = (key: string, data: Quote, fetchedAt: number) => q.run("INSERT INTO market_cache (key, payload, fetched_at) VALUES (?, ?, ?)", [key, JSON.stringify(data), fetchedAt]);
const count = async (table: string) => (await q.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))!.n;
const read = () => readWatchlist(q, provider, false);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", () => {
    throw new Error("The tests never use the network");
  });
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  provider = fakeProvider();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("addFavorite", () => {
  it("gives back the favorite that already exists", async () => {
    const id = await addFavorite(q, PETR4);
    expect(await addFavorite(q, { ...PETR4, name: "Another name" })).toBe(id);
    expect(await count("watchlist")).toBe(1);
    expect((await read()).favorites.map((f) => f.name)).toEqual(["Petrobras PN"]);
  });

  it("keeps apart the same code in another class", async () => {
    const paper = await addFavorite(q, { ...BTC, class: "etf" });
    const coin = await addFavorite(q, BTC);
    expect(coin).not.toBe(paper);
    expect(await count("watchlist")).toBe(2);
  });

  it("trims the name, cuts it at 60 letters and uses the code when it is empty", async () => {
    await addFavorite(q, { ...PETR4, name: "  Petrobras  " });
    await addFavorite(q, { ...BTC, name: "x".repeat(80) });
    await addFavorite(q, { class: "stock", symbol: "VALE3", name: "   " });
    expect((await read()).favorites.map((f) => f.name)).toEqual(["VALE3", "x".repeat(60), "Petrobras"]);
  });

  it.each([
    ["a class with no price", { class: "fixed", symbol: "CDB1", name: "CDB" }],
    ["a code in lower case", { class: "stock", symbol: "petr4", name: "Petrobras" }],
    ["a code with a dot", { class: "stock", symbol: "PETR4.SA", name: "Petrobras" }],
    ["an empty code", { class: "stock", symbol: "", name: "Petrobras" }],
  ])("refuses %s", async (_, input) => {
    await expect(addFavorite(q, input as FavoriteInput)).rejects.toThrow(new InputError("Escolha um investimento da busca."));
    expect(await count("watchlist")).toBe(0);
  });
});

describe("folders", () => {
  it("lists them in the order they were made, and renames one", async () => {
    const b = await saveFolder(q, "Dividendos");
    const a = await saveFolder(q, "  Cripto  ");
    expect(await saveFolder(q, "Renda", b)).toBe(b);
    expect((await read()).folders).toEqual([
      { id: b, name: "Renda" },
      { id: a, name: "Cripto" },
    ]);
  });

  it("refuses a name that another folder has, ignoring case", async () => {
    const first = await saveFolder(q, "Dividendos");
    const other = await saveFolder(q, "Cripto");
    await expect(saveFolder(q, " DIVIDENDOS ")).rejects.toThrow(new InputError("Já existe uma pasta com esse nome."));
    await expect(saveFolder(q, "dividendos", other)).rejects.toThrow(new InputError("Já existe uma pasta com esse nome."));
    // A folder may change only the case of its own name.
    expect(await saveFolder(q, "DIVIDENDOS", first)).toBe(first);
    expect((await read()).folders.map((f) => f.name)).toEqual(["DIVIDENDOS", "Cripto"]);
  });

  it("refuses an empty name and a folder that does not exist", async () => {
    await expect(saveFolder(q, "   ")).rejects.toThrow(new InputError("Dê um nome à pasta."));
    await expect(saveFolder(q, "Nova", 999)).rejects.toThrow(new InputError("Pasta não encontrada."));
    expect(await count("watch_folders")).toBe(0);
  });

  it("keeps the favorites when a folder is deleted", async () => {
    const petr = await addFavorite(q, PETR4);
    const btc = await addFavorite(q, BTC);
    const gone = await saveFolder(q, "Gone");
    const stays = await saveFolder(q, "Stays");
    await setFolders(q, petr, [gone, stays]);
    await setFolders(q, btc, [gone]);
    await deleteFolder(q, gone);
    const list = await read();
    expect(list.folders).toEqual([{ id: stays, name: "Stays" }]);
    expect(list.favorites.map((f) => [f.symbol, f.folder_ids])).toEqual([
      ["BTC", []],
      ["PETR4", [stays]],
    ]);
  });

  it("takes a favorite out of its folders when it is removed", async () => {
    const petr = await addFavorite(q, PETR4);
    const folder = await saveFolder(q, "Bancos");
    await setFolders(q, petr, [folder]);
    await removeFavorite(q, petr);
    expect(await read()).toEqual({ folders: [{ id: folder, name: "Bancos" }], favorites: [] });
    expect(await count("watch_folder_items")).toBe(0);
  });
});

describe("setFolders", () => {
  it("replaces the folders of a favorite, once each", async () => {
    const petr = await addFavorite(q, PETR4);
    const a = await saveFolder(q, "A");
    const b = await saveFolder(q, "B");
    await setFolders(q, petr, [a, a, b]);
    expect((await read()).favorites[0].folder_ids.sort()).toEqual([a, b].sort());
    await setFolders(q, petr, [b]);
    expect((await read()).favorites[0].folder_ids).toEqual([b]);
    await setFolders(q, petr, []);
    expect((await read()).favorites[0].folder_ids).toEqual([]);
  });

  it("refuses a favorite or a folder that does not exist and keeps the folders it had", async () => {
    const petr = await addFavorite(q, PETR4);
    const a = await saveFolder(q, "A");
    await setFolders(q, petr, [a]);
    await expect(setFolders(q, 999, [a])).rejects.toThrow(new InputError("Favorito não encontrado."));
    await expect(setFolders(q, petr, [999])).rejects.toThrow(new InputError("Pasta não encontrada."));
    await expect(setFolders(q, petr, [a, 999])).rejects.toThrow(new InputError("Pasta não encontrada."));
    expect((await read()).favorites[0].folder_ids).toEqual([a]);
  });
});

describe("readWatchlist", () => {
  it("is empty at first", async () => {
    expect(await read()).toEqual({ folders: [], favorites: [] });
  });

  it("gives the newest first with the prices stored, and asks nothing with refresh off", async () => {
    await addFavorite(q, PETR4);
    await addFavorite(q, BTC);
    await addFavorite(q, { class: "fii", symbol: "HGLG11", name: "Patria Log" });
    await storeQuote(quoteKey("stock", "PETR4"), quote(38.5, 38), NOW - MINUTE);
    await storeQuote(quoteKey("crypto", "BTC"), quote(550000, 540000), NOW - 60 * MINUTE);
    const list = await read();
    expect(list.favorites.map((f) => [f.symbol, f.quote, f.stale])).toEqual([
      ["HGLG11", null, false],
      ["BTC", quote(550000, 540000), true],
      ["PETR4", quote(38.5, 38), false],
    ]);
    expect(provider.quote).not.toHaveBeenCalled();
  });

  it("does not take the price of a paper for a coin with the same code", async () => {
    await addFavorite(q, { class: "crypto", symbol: "PETR4", name: "Not a paper" });
    await storeQuote(quoteKey("stock", "PETR4"), quote(38.5), NOW);
    expect((await read()).favorites[0].quote).toBeNull();
  });

  it("asks the market for what is missing or old when refreshing", async () => {
    await addFavorite(q, PETR4);
    await addFavorite(q, BTC);
    await storeQuote(quoteKey("stock", "PETR4"), quote(38.5), NOW - MINUTE);
    provider.quote.mockResolvedValue(quote(551000));
    const list = await readWatchlist(q, provider, true);
    expect(provider.quote.mock.calls).toEqual([["crypto", "BTC"]]);
    expect(list.favorites.map((f) => [f.symbol, f.quote?.price, f.stale])).toEqual([
      ["BTC", 551000, false],
      ["PETR4", 38.5, false],
    ]);
  });
});

describe("migration 10", () => {
  it("keeps every row of a database at version 9 and adds empty favorites that work", async () => {
    const old = createDb(":memory:");
    await old.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)");
    for (const step of MIGRATIONS.slice(0, 9)) await old.executeMultiple(step);
    await old.executeMultiple(`
      INSERT INTO schema_version (version) VALUES (9);
      INSERT INTO accounts (id, name, kind, include_in_total, external_id) VALUES (1, 'Itau', 'checking', 1, 'ext-account-1'), (2, 'XP', 'investment', 0, NULL);
      INSERT INTO cards (id, name, closing_day, due_day, payment_account_id) VALUES (1, 'Nubank', 3, 10, 1);
      INSERT INTO categories (id, name, kind) VALUES (50, 'Mercado', 'expense');
      INSERT INTO tags (id, name) VALUES (1, 'casa');
      INSERT INTO transactions (id, type, description, amount_cents, date, purchase_date, account_id, to_account_id, category_id, notes, reserve_kind) VALUES
        (1, 'expense', 'Mercado', -1000, '2026-12-05', '2026-12-05', 1, NULL, 50, 'nota', NULL),
        (2, 'transfer', 'Guardar', 5000, '2026-12-06', '2026-12-06', 1, 2, NULL, NULL, 'deposit');
      INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (1, 1);
      INSERT INTO attachments (transaction_id, name, mime, size, content) VALUES (1, 'nota.pdf', 'application/pdf', 3, x'010203');
      INSERT INTO appointments (title, date, time) VALUES ('Dentista', '2026-12-20', '09:00');
      INSERT INTO reserve (id, target_cents, cdi_rate, yield_since) VALUES (1, 2500000, 0.14, '2026-12-01');
      INSERT INTO budget (id, total_cents, since) VALUES (1, 880000, '2026-11');
      INSERT INTO settings (key, value) VALUES ('theme', 'dark');
      INSERT INTO investment_accounts (account_id) VALUES (2);
      INSERT INTO investments (id, account_id, class, name, symbol) VALUES (1, 2, 'stock', 'Petrobras', 'PETR4');
      INSERT INTO investment_moves (id, investment_id, kind, date, quantity, amount_cents) VALUES (1, 1, 'buy', '2026-12-01', 10, 100000);
      INSERT INTO transactions (id, type, description, amount_cents, date, purchase_date, paid, account_id, investment_move_id, investment_kind) VALUES (3, 'adjustment', 'Já investido: PETR4', 100000, '2026-12-01', '2026-12-01', 1, 2, 1, 'buy');
      INSERT INTO market_cache (key, payload, fetched_at) VALUES ('quote:b3:PETR4', '{"price":38.5,"previous":38,"at":"2026-12-14T15:00:00.000Z"}', 1);
      INSERT INTO market_rates (series, date, value) VALUES ('cdi', '2026-12-11', 0.00055);`);
    const oldQ = sql(old);
    const tables = (await oldQ.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_version' ORDER BY name")).map((t) => t.name);
    const rows = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await oldQ.all(`SELECT * FROM ${t} ORDER BY rowid`)] as const)));
    const beforeRows = await rows();

    await migrate(old);

    // Migration 11 only adds empty import columns to these two tables.
    const imported = { import_batch_id: null, import_key: null };
    expect(await rows()).toEqual({
      ...beforeRows,
      transactions: beforeRows.transactions.map((row) => ({ ...row, ...imported })),
      investment_moves: beforeRows.investment_moves.map((row) => ({ ...row, ...imported })),
    });
    expect(await oldQ.get("SELECT version FROM schema_version")).toEqual({ version: MIGRATIONS.length });
    for (const table of ["watchlist", "watch_folders", "watch_folder_items"]) expect(await oldQ.all(`SELECT * FROM ${table}`)).toEqual([]);

    // The old investment is still read, and favorites work on the migrated database.
    expect((await readPortfolio(oldQ, provider, TODAY))!.holdings.map((h) => [h.symbol, h.cost_cents])).toEqual([["PETR4", 100000]]);
    const fav = await addFavorite(oldQ, PETR4);
    const folder = await saveFolder(oldQ, "Petróleo");
    await setFolders(oldQ, fav, [folder]);
    expect((await readWatchlist(oldQ, provider, false)).favorites).toMatchObject([{ id: fav, symbol: "PETR4", folder_ids: [folder], quote: { price: 38.5 }, stale: true }]);

    // Running it again changes nothing.
    await migrate(old);
    expect(await oldQ.get("SELECT version FROM schema_version")).toEqual({ version: MIGRATIONS.length });
    expect(await oldQ.all("SELECT id, symbol FROM watchlist")).toEqual([{ id: fav, symbol: "PETR4" }]);
  });

  it("removes the favorite from its folders when either is deleted in the database", async () => {
    const fav = await addFavorite(q, PETR4);
    const folder = await saveFolder(q, "A");
    await setFolders(q, fav, [folder]);
    await q.run("DELETE FROM watchlist WHERE id = ?", [fav]);
    expect(await count("watch_folder_items")).toBe(0);
    const again = await addFavorite(q, PETR4);
    await setFolders(q, again, [folder]);
    await q.run("DELETE FROM watch_folders WHERE id = ?", [folder]);
    expect(await count("watch_folder_items")).toBe(0);
  });
});

