// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { brDate, todayIso, type IsoDate } from "@/domain/dates";
import { isQuoted, type AssetClass, type MoveKind } from "@/domain/investments";
import { rowKeys, type ListedAsset, type ParsedFile } from "@/domain/import/b3";
import { assetOutcome, buildPlan, type ExistingInvestment, type ExistingMove, type ImportPlan, type PlannedAsset } from "@/domain/import/b3-plan";
import { addMove, createInvestment, type InvestmentMoveInput } from "../investments";
import { b3List, storedB3 } from "../market/store";
import type { MarketDataProvider } from "../market/types";
import { InputError } from "../mutations";
import type { Q } from "../sql";

// Investments brought from the B3 "Área do Investidor" (or a plain CSV): a preview of what the files propose, the import of
// what was chosen as one batch, and the undo of a batch. Every move goes through `createInvestment` and `addMove`, so the
// rules of a typed move hold: sells keep their cost, nothing is traded before a later sell, nothing is sold that was not there.
//
// Money: buys are "Já investido" (side "before"), so the past brings no transfers into the lançamentos, only the adjustment
// that the investment account had that money. Sells and proventos stay in the investment account (side "here").

export type ImportResult = { batch_id: number; investments: number; moves: number; assets: number; dividends_cents: number };
export type UndoResult = { moves: number; investments: number };

const KEY_CHUNK = 500;
const MAX_KEY = 64;

async function checkAccount(q: Q, accountId: unknown) {
  if (!Number.isSafeInteger(accountId)) throw new InputError("Escolha uma conta de investimentos.");
  const ok = await q.get("SELECT 1 FROM investment_accounts i JOIN accounts a ON a.id = i.account_id WHERE i.account_id = ? AND a.archived = 0", [accountId as number]);
  if (!ok) throw new InputError("Escolha uma conta de investimentos.");
}

/** Investments of the account with their moves, oldest first. */
async function existingOf(q: Q, accountId: number): Promise<ExistingInvestment[]> {
  const investments = await q.all<{ id: number; class: AssetClass; symbol: string | null; name: string }>("SELECT id, class, symbol, name FROM investments WHERE account_id = ? ORDER BY id", [accountId]);
  const moves = await q.all<ExistingMove & { investment_id: number }>(
    "SELECT m.investment_id, m.kind, m.date, m.quantity, m.amount_cents, m.import_key FROM investment_moves m JOIN investments i ON i.id = m.investment_id WHERE i.account_id = ? ORDER BY m.date, m.id",
    [accountId],
  );
  return investments.map((i) => ({ ...i, moves: moves.filter((m) => m.investment_id === i.id).map(({ kind, date, quantity, amount_cents, import_key }) => ({ kind: kind as MoveKind, date, quantity, amount_cents, import_key })) }));
}

/** Keys of these files already stored, in any account. */
async function importedKeys(q: Q, files: ParsedFile[]): Promise<Set<string>> {
  const keys = files.flatMap((f) => (f.layout === "position" ? [] : rowKeys(f.rows)));
  const found = new Set<string>();
  for (let i = 0; i < keys.length; i += KEY_CHUNK) {
    const chunk = keys.slice(i, i + KEY_CHUNK);
    const rows = await q.all<{ import_key: string }>(`SELECT DISTINCT import_key FROM investment_moves WHERE import_key IN (${chunk.map(() => "?").join(", ")})`, chunk);
    for (const r of rows) found.add(r.import_key);
  }
  return found;
}

/** The stored market list; asked to the provider only when there is none yet. Without it, the kinds are guessed by the code. */
async function listOf(q: Q, provider: MarketDataProvider | null): Promise<Map<string, ListedAsset>> {
  let stored = await storedB3(q);
  if (!stored.size && provider) {
    await b3List(q, provider).catch(() => null);
    stored = await storedB3(q);
  }
  return new Map([...stored].map(([symbol, a]) => [symbol, { class: a.class, name: a.name }]));
}

async function planOf(q: Q, files: ParsedFile[], accountId: number, provider: MarketDataProvider | null): Promise<ImportPlan> {
  await checkAccount(q, accountId);
  return buildPlan(files, { list: await listOf(q, provider), existing: await existingOf(q, accountId), imported: await importedKeys(q, files) });
}

/** What the files propose for the account. Saves nothing (besides the market list, when it was missing). */
export async function previewB3(q: Q, files: ParsedFile[], accountId: number, provider: MarketDataProvider | null = null): Promise<ImportPlan> {
  return planOf(q, files, accountId, provider);
}

const label = (asset: PlannedAsset) => asset.symbol ?? asset.name;

function checkSelection(selected: unknown): Set<string> {
  if (!Array.isArray(selected) || selected.some((k) => typeof k !== "string" || k.length > MAX_KEY)) throw new InputError("Seleção inválida.");
  const set = new Set(selected as string[]);
  if (!set.size) throw new InputError("Escolha pelo menos um movimento para importar.");
  return set;
}

/**
 * Imports the rows chosen, as one batch, inside the caller's transaction. The files are read again, so the server decides
 * what each key means; keys that are not in the files are ignored. Any row that does not add up stops everything.
 */
export async function commitB3(q: Q, files: ParsedFile[], accountId: number, selected: unknown, today: IsoDate = todayIso(), provider: MarketDataProvider | null = null): Promise<ImportResult> {
  const wanted = checkSelection(selected);
  const plan = await planOf(q, files, accountId, provider);
  const work = plan.assets
    .map((asset) => {
      const chosen = new Set(asset.moves.filter((m) => wanted.has(m.key)).map((m) => m.key));
      return { asset, chosen, outcome: assetOutcome(asset, chosen) };
    })
    .filter((w) => w.chosen.size > 0);
  if (!work.length) throw new InputError("Escolha pelo menos um movimento para importar.");
  for (const { asset, outcome } of work) {
    const problem = Object.values(outcome.problems)[0];
    if (problem) throw new InputError(`${label(asset)}: ${problem}`);
  }

  const source = files.some((f) => f.layout !== "csv") ? "b3" : "csv";
  const names = files.map((f) => f.name).join(", ").slice(0, 300);
  const batch = (await q.run("INSERT INTO import_batches (kind, source, file_name, account_id) VALUES ('investments', ?, ?, ?)", [source, names, accountId])).lastInsertRowid;

  let created = 0;
  let moves = 0;
  let dividends = 0;
  for (const { asset, outcome } of work) {
    const byKey = new Map(asset.moves.map((m) => [m.key, m]));
    const quoted = isQuoted(asset.class);
    const inputOf = (o: (typeof outcome.order)[number]): InvestmentMoveInput => {
      const m = byKey.get(o.key)!;
      return {
        kind: m.kind === "adjust" ? "buy" : m.kind,
        date: m.date,
        quantity: quoted ? o.quantity : null,
        amount_cents: m.amount_cents,
        closes: m.kind === "sell" && o.closes,
        side: m.kind === "buy" ? { type: "before" } : { type: "here" },
      };
    };
    const tag = (moveId: number, key: string) => q.run("UPDATE investment_moves SET import_batch_id = ?, import_key = ? WHERE id = ?", [batch, key, moveId]);
    const guarded = async <T>(key: string, fn: () => Promise<T>) => {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof InputError) throw new InputError(`${label(asset)} em ${brDate(byKey.get(key)!.date)}: ${err.message}`);
        throw err;
      }
    };

    let id = asset.investment_id;
    let first: string | null = null;
    if (id === null) {
      const buy = outcome.order.find((o) => byKey.get(o.key)!.kind === "buy")!;
      first = buy.key;
      const input = { account_id: accountId, class: asset.class, name: asset.name, symbol: quoted ? asset.symbol : null, product: asset.product, terms: asset.terms };
      id = await guarded(buy.key, () => createInvestment(q, input, inputOf(buy), today));
      const moveId = (await q.get<{ id: number }>("SELECT max(id) AS id FROM investment_moves WHERE investment_id = ?", [id]))!.id;
      await tag(moveId, buy.key);
      created++;
      moves++;
    }
    for (const o of outcome.order) {
      if (o.key === first) continue;
      const moveId = await guarded(o.key, () => addMove(q, id, inputOf(o), today));
      await tag(moveId, o.key);
      moves++;
    }
    dividends += outcome.dividends_cents;
  }
  return { batch_id: batch, investments: created, moves, assets: work.length, dividends_cents: dividends };
}

/**
 * Removes the moves of a batch, their lançamentos, and the investments left with nothing. Refuses when something registered
 * later depends on them: a sell after an imported trade (its cost came from them), or moves that would be left with no buy.
 */
export async function undoB3Batch(q: Q, batchId: unknown): Promise<UndoResult> {
  if (!Number.isSafeInteger(batchId)) throw new InputError("Importação não encontrada.");
  const batch = await q.get<{ id: number }>("SELECT id FROM import_batches WHERE id = ? AND kind = 'investments'", [batchId as number]);
  if (!batch) throw new InputError("Importação não encontrada.");
  type Row = { id: number; investment_id: number; kind: MoveKind; date: IsoDate; import_batch_id: number | null; name: string; symbol: string | null };
  const rows = await q.all<Row>(
    `SELECT m.id, m.investment_id, m.kind, m.date, m.import_batch_id, i.name, i.symbol FROM investment_moves m JOIN investments i ON i.id = m.investment_id
     WHERE m.investment_id IN (SELECT investment_id FROM investment_moves WHERE import_batch_id = ?) ORDER BY m.date, m.id`,
    [batch.id],
  );
  const ours = rows.filter((r) => r.import_batch_id === batch.id);
  for (const investment of new Set(ours.map((r) => r.investment_id))) {
    const all = rows.filter((r) => r.investment_id === investment);
    const mine = all.filter((r) => r.import_batch_id === batch.id);
    const others = all.filter((r) => r.import_batch_id !== batch.id);
    const name = all[0].symbol ?? all[0].name;
    const firstTrade = mine.find((r) => r.kind === "buy" || r.kind === "sell");
    if (firstTrade) {
      const later = others.findLast((r) => r.kind === "sell" && (r.date > firstTrade.date || (r.date === firstTrade.date && r.id > firstTrade.id)));
      if (later) throw new InputError(`Exclua antes a venda de ${name} de ${brDate(later.date)}, que veio depois e usa o custo das compras importadas.`);
    }
    if (others.length && mine.some((r) => r.kind === "buy") && !others.some((r) => r.kind === "buy"))
      throw new InputError(`${name} tem movimentos registrados depois da importação que ficariam sem compra. Exclua-os antes de desfazer.`);
  }
  const ids = ours.map((r) => r.id);
  const touched = [...new Set(ours.map((r) => r.investment_id))];
  for (let i = 0; i < ids.length; i += KEY_CHUNK) {
    const chunk = ids.slice(i, i + KEY_CHUNK);
    const marks = chunk.map(() => "?").join(", ");
    await q.run(`DELETE FROM transactions WHERE investment_move_id IN (${marks})`, chunk);
    await q.run(`DELETE FROM investment_moves WHERE id IN (${marks})`, chunk);
  }
  let removed = 0;
  for (const id of touched) {
    if (await q.get("SELECT 1 FROM investment_moves WHERE investment_id = ?", [id])) continue;
    await q.run("DELETE FROM investments WHERE id = ?", [id]);
    removed++;
  }
  await q.run("DELETE FROM import_batches WHERE id = ?", [batch.id]);
  return { moves: ids.length, investments: removed };
}
