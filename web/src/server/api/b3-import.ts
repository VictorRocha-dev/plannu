import "server-only";
import type { WireFile } from "@/domain/import/b3";
import type { ExistingMove, ImportPlan, PlannedAsset, PlannedMove, PlannedNote } from "@/domain/import/b3-plan";
import { ApiError, apiFetch } from "../api-client";
import { lower, toTerms, type HoldingPayload } from "./investment-wire";
import { segment } from "./http";
import type { WithApiIds } from "./types";

// Import of investments from the B3 files over the Spring API. The browser reads the spreadsheets and sends their rows in
// the compact form of `WireFile`; they are opened here into what the API takes, and the API checks everything again.

export type ImportResult = { batch_id: string; investments: number; moves: number; assets: number; dividends_cents: number };
export type UndoResult = { moves: number; investments: number };

const INVALID_FILE = "Arquivo inválido. Envie de novo.";
const invalid = () => new ApiError(400, "Arquivo inválido", INVALID_FILE);

/** One file as the API takes it: the rows as objects, the texts in place. */
function expandFile(file: WireFile) {
  if (!file || typeof file !== "object" || !Array.isArray(file.texts) || !Array.isArray(file.rows) || !Array.isArray(file.positions)) throw invalid();
  const text = (index: number) => {
    const value = file.texts[index];
    if (typeof value !== "string") throw invalid();
    return value;
  };
  return {
    name: file.name,
    layout: file.layout,
    rows: file.rows.map((row) => {
      if (!Array.isArray(row) || row.length !== 10) throw invalid();
      const [line, date, type, direction, product, institution, market, quantity, price, totalCents] = row;
      return { line, date, type: text(type), direction: direction === 0 ? "in" : "out", product: text(product), institution: text(institution), market: text(market), quantity, price, totalCents };
    }),
    positions: file.positions.map((position) => {
      if (!Array.isArray(position) || position.length !== 4) throw invalid();
      const [line, product, institution, quantity] = position;
      return { line, product: text(product), institution: text(institution), quantity };
    }),
    skipped: file.skipped,
  };
}

type MovePayload = { kind: string; date: string; quantity: number | null; amountCents: number; importKey: string | null };
type PlannedMovePayload = { key: string; kind: string; label: string; date: string; quantity: number | null; price: number | null; amountCents: number; source: string; file: number; line: number; ends: boolean; duplicate: string | null };
type PlannedAssetPayload = {
  key: string;
  assetClass: string;
  symbol: string | null;
  name: string;
  product: string | null;
  terms: HoldingPayload["terms"];
  note: string | null;
  investmentId: string | null;
  existing: MovePayload[];
  moves: PlannedMovePayload[];
  notes: PlannedNote[];
  blocked: Record<string, string>;
  b3Quantity: number | null;
};
type ImportPlanPayload = {
  files: { name: string; layout: string; rows: number; skipped: number }[];
  assets: PlannedAssetPayload[];
  others: PlannedNote[];
  warnings: string[];
  selected: string[];
};

const toExisting = (m: MovePayload): ExistingMove => ({ kind: lower(m.kind) as ExistingMove["kind"], date: m.date, quantity: m.quantity, amount_cents: m.amountCents, import_key: m.importKey });

const toPlannedMove = (m: PlannedMovePayload): PlannedMove => ({
  key: m.key,
  kind: lower(m.kind) as PlannedMove["kind"],
  label: m.label,
  date: m.date,
  quantity: m.quantity,
  price: m.price,
  amount_cents: m.amountCents,
  source: lower(m.source) as PlannedMove["source"],
  file: m.file,
  line: m.line,
  ends: m.ends,
  duplicate: m.duplicate,
});

const toPlannedAsset = (a: PlannedAssetPayload): WithApiIds<PlannedAsset> => ({
  key: a.key,
  class: lower(a.assetClass) as PlannedAsset["class"],
  symbol: a.symbol,
  name: a.name,
  product: a.product ? (lower(a.product) as NonNullable<PlannedAsset["product"]>) : null,
  terms: toTerms(a.terms),
  note: a.note,
  investment_id: a.investmentId,
  existing: a.existing.map(toExisting),
  moves: a.moves.map(toPlannedMove),
  notes: a.notes,
  blocked: a.blocked,
  b3_quantity: a.b3Quantity,
});

/** What the files propose for the account. Saves nothing. */
export async function previewB3(files: WireFile[], accountId: string): Promise<WithApiIds<ImportPlan>> {
  const plan = await apiFetch<ImportPlanPayload>("/investments/imports/b3/preview", { method: "POST", json: { accountId, files: files.map(expandFile) } });
  return {
    files: plan.files.map((f) => ({ name: f.name, layout: lower(f.layout) as ImportPlan["files"][number]["layout"], rows: f.rows, skipped: f.skipped })),
    assets: plan.assets.map(toPlannedAsset),
    others: plan.others,
    warnings: plan.warnings,
    selected: plan.selected,
  };
}

/** Imports the chosen rows as one batch that can be undone. All or nothing. */
export async function commitB3(files: WireFile[], accountId: string, selected: string[]): Promise<ImportResult> {
  const result = await apiFetch<{ batchId: string; investments: number; moves: number; assets: number; dividendsCents: number }>("/investments/imports/b3", {
    method: "POST",
    json: { accountId, files: files.map(expandFile), selected },
  });
  return { batch_id: result.batchId, investments: result.investments, moves: result.moves, assets: result.assets, dividends_cents: result.dividendsCents };
}

/** Removes the moves of a batch, their lançamentos and the investments left with nothing. */
export async function undoB3Batch(batchId: string): Promise<UndoResult> {
  const result = await apiFetch<UndoResult>(`/investments/imports/${segment(batchId)}`, { method: "DELETE" });
  return { moves: result.moves, investments: result.investments };
}
