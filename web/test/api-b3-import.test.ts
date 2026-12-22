import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WireFile } from "../src/domain/import/b3";

const mocks = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      readonly status: number,
      readonly title: string,
      readonly detail?: string,
      readonly type?: string,
      readonly extensions: Record<string, unknown> = {},
    ) {
      super(detail ?? title);
    }
  }
  return { apiFetch: vi.fn(), ApiError, requireUser: vi.fn(), revalidatePath: vi.fn(), allow: vi.fn() };
});
vi.mock("../src/server/api-client", () => ({ apiFetch: mocks.apiFetch, ApiError: mocks.ApiError }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/rate-limit", () => ({
  allow: mocks.allow,
  clientAddress: (headers: Headers) => headers.get("x-forwarded-for"),
  TOO_MANY: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
}));

import { commitInvestmentImportAction, previewInvestmentImportAction, undoInvestmentImportAction } from "../src/server/api/b3-import-actions";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const INVESTMENT = "33333333-3333-4333-8333-333333333333";
const BATCH = "55555555-5555-4555-8555-555555555555";

const file: WireFile = {
  name: "movimentacao.xlsx",
  layout: "movement",
  texts: ["Transferência - Liquidação", "PETR4 - PETROLEO BRASILEIRO S/A", "XP INVESTIMENTOS", ""],
  rows: [[2, "2026-03-02", 0, 0, 1, 2, 3, 100, 30.5, 305000]],
  positions: [],
  skipped: 1,
};
const positionFile: WireFile = { name: "posicao.xlsx", layout: "position", texts: ["PETR4 - PETROLEO", "XP"], rows: [], positions: [[3, 0, 1, 100]], skipped: 0 };

const planPayload = {
  files: [{ name: "movimentacao.xlsx", layout: "MOVEMENT", rows: 1, skipped: 1 }],
  assets: [
    {
      key: "stock:PETR4",
      assetClass: "STOCK",
      symbol: "PETR4",
      name: "Petrobras",
      product: null,
      terms: null,
      note: null,
      investmentId: INVESTMENT,
      existing: [{ kind: "BUY", date: "2026-01-02", quantity: 50, amountCents: 150000, importKey: "b3m:abc" }],
      moves: [
        { key: "b3m:def", kind: "BUY", label: "Compra", date: "2026-03-02", quantity: 100, price: 30.5, amountCents: 305000, source: "MOVEMENT", file: 0, line: 2, ends: false, duplicate: null },
        { key: "b3m:ghi", kind: "DIVIDEND", label: "JCP", date: "2026-04-02", quantity: null, price: null, amountCents: 1200, source: "MOVEMENT", file: 0, line: 3, ends: false, duplicate: "Já existe um provento nessa data." },
      ],
      notes: [{ file: 0, line: 4, date: "2026-03-05", label: "Direitos", text: "Ignorado", warn: false }],
      blocked: { "b3m:ghi": "Já está no Plannu." },
      b3Quantity: 150,
    },
    {
      key: "fixed:tesouro",
      assetClass: "FIXED",
      symbol: null,
      name: "Tesouro Selic 2029",
      product: "TREASURY",
      terms: { index: "SELIC", rate: 1, maturity: "2029-03-01" },
      note: "Confira o rendimento.",
      investmentId: null,
      existing: [],
      moves: [],
      notes: [],
      blocked: {},
      b3Quantity: null,
    },
  ],
  others: [{ file: 0, line: 9, date: "2026-03-09", label: "Opção", text: "Opções não entram.", warn: true }],
  warnings: ["Uma linha ficou de fora."],
  selected: ["b3m:def"],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ userId: "u1" });
  mocks.allow.mockReturnValue(true);
});

describe("previewInvestmentImportAction", () => {
  it("opens the compact rows into the API's objects and maps the plan back", async () => {
    mocks.apiFetch.mockResolvedValue(planPayload);
    const result = await previewInvestmentImportAction([file, positionFile], ACCOUNT);
    expect(mocks.apiFetch).toHaveBeenCalledWith("/investments/imports/b3/preview", {
      method: "POST",
      json: {
        accountId: ACCOUNT,
        files: [
          {
            name: "movimentacao.xlsx",
            layout: "movement",
            rows: [
              {
                line: 2,
                date: "2026-03-02",
                type: "Transferência - Liquidação",
                direction: "in",
                product: "PETR4 - PETROLEO BRASILEIRO S/A",
                institution: "XP INVESTIMENTOS",
                market: "",
                quantity: 100,
                price: 30.5,
                totalCents: 305000,
              },
            ],
            positions: [],
            skipped: 1,
          },
          { name: "posicao.xlsx", layout: "position", rows: [], positions: [{ line: 3, product: "PETR4 - PETROLEO", institution: "XP", quantity: 100 }], skipped: 0 },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.files).toEqual([{ name: "movimentacao.xlsx", layout: "movement", rows: 1, skipped: 1 }]);
    expect(result.data.selected).toEqual(["b3m:def"]);
    expect(result.data.warnings).toEqual(["Uma linha ficou de fora."]);
    expect(result.data.others).toEqual([{ file: 0, line: 9, date: "2026-03-09", label: "Opção", text: "Opções não entram.", warn: true }]);
    expect(result.data.assets[0]).toEqual({
      key: "stock:PETR4",
      class: "stock",
      symbol: "PETR4",
      name: "Petrobras",
      product: null,
      terms: null,
      note: null,
      investment_id: INVESTMENT,
      existing: [{ kind: "buy", date: "2026-01-02", quantity: 50, amount_cents: 150000, import_key: "b3m:abc" }],
      moves: [
        { key: "b3m:def", kind: "buy", label: "Compra", date: "2026-03-02", quantity: 100, price: 30.5, amount_cents: 305000, source: "movement", file: 0, line: 2, ends: false, duplicate: null },
        { key: "b3m:ghi", kind: "dividend", label: "JCP", date: "2026-04-02", quantity: null, price: null, amount_cents: 1200, source: "movement", file: 0, line: 3, ends: false, duplicate: "Já existe um provento nessa data." },
      ],
      notes: [{ file: 0, line: 4, date: "2026-03-05", label: "Direitos", text: "Ignorado", warn: false }],
      blocked: { "b3m:ghi": "Já está no Plannu." },
      b3_quantity: 150,
    });
    expect(result.data.assets[1]).toMatchObject({ class: "fixed", product: "treasury", terms: { index: "selic", rate: 1, maturity: "2029-03-01" }, investment_id: null, note: "Confira o rendimento.", b3_quantity: null });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("sends the direction of a sell as out", async () => {
    mocks.apiFetch.mockResolvedValue(planPayload);
    await previewInvestmentImportAction([{ ...file, rows: [[2, "2026-03-02", 0, 1, 1, 2, 3, null, null, null]] }], ACCOUNT);
    const body = mocks.apiFetch.mock.calls[0]![1].json as { files: { rows: { direction: string; quantity: number | null }[] }[] };
    expect(body.files[0]!.rows[0]).toMatchObject({ direction: "out", quantity: null });
  });

  it("refuses a file whose rows point to texts that are not there, before calling the API", async () => {
    const broken: WireFile = { ...file, rows: [[2, "2026-03-02", 0, 0, 1, 2, 99, 100, 30.5, 305000]] };
    expect(await previewInvestmentImportAction([broken], ACCOUNT)).toEqual({ ok: false, error: "Arquivo inválido. Envie de novo." });
    expect(await previewInvestmentImportAction([{ ...file, rows: [[1, 2]] as unknown as WireFile["rows"] }], ACCOUNT)).toEqual({ ok: false, error: "Arquivo inválido. Envie de novo." });
    expect(await previewInvestmentImportAction([null as unknown as WireFile], ACCOUNT)).toEqual({ ok: false, error: "Arquivo inválido. Envie de novo." });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("shows the API's text when the files are refused, and a generic one when it fails", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new mocks.ApiError(400, "Dados inválidos", "Escolha uma conta de investimentos."));
    expect(await previewInvestmentImportAction([file], ACCOUNT)).toEqual({ ok: false, error: "Escolha uma conta de investimentos." });
    mocks.apiFetch.mockRejectedValueOnce(new mocks.ApiError(413, "Payload Too Large", "Os arquivos passam de 6 MB. Baixe um período menor."));
    expect(await previewInvestmentImportAction([file], ACCOUNT)).toEqual({ ok: false, error: "Os arquivos passam de 6 MB. Baixe um período menor." });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValueOnce(new Error("socket hang up"));
    expect(await previewInvestmentImportAction([file], ACCOUNT)).toEqual({ ok: false, error: "Não foi possível ler os arquivos. Tente de novo." });
    log.mockRestore();
  });

  it("limits how often a person imports, and counts by user and address", async () => {
    mocks.allow.mockReturnValue(false);
    expect(await previewInvestmentImportAction([file], ACCOUNT)).toEqual({ ok: false, error: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo." });
    expect(mocks.allow).toHaveBeenCalledWith("import", ["u1", "203.0.113.9"]);
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
});

describe("commitInvestmentImportAction", () => {
  it("sends the files with the chosen keys and maps the result", async () => {
    mocks.apiFetch.mockResolvedValue({ batchId: BATCH, investments: 2, moves: 5, assets: 2, dividendsCents: 1200 });
    expect(await commitInvestmentImportAction([file], ACCOUNT, ["b3m:def"])).toEqual({ ok: true, data: { batch_id: BATCH, investments: 2, moves: 5, assets: 2, dividends_cents: 1200 } });
    const [path, init] = mocks.apiFetch.mock.calls[0]!;
    expect(path).toBe("/investments/imports/b3");
    expect(init.method).toBe("POST");
    expect(init.json).toMatchObject({ accountId: ACCOUNT, selected: ["b3m:def"], files: [{ name: "movimentacao.xlsx", layout: "movement" }] });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("answers the API's text when a row does not add up, and saves nothing", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(400, "Dados inválidos", "A quantidade é maior do que a que você tinha nessa data."));
    expect(await commitInvestmentImportAction([file], ACCOUNT, ["b3m:def"])).toEqual({ ok: false, error: "A quantidade é maior do que a que você tinha nessa data." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("limits how often a person imports", async () => {
    mocks.allow.mockReturnValue(false);
    expect((await commitInvestmentImportAction([file], ACCOUNT, ["k"])).ok).toBe(false);
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
});

describe("undoInvestmentImportAction", () => {
  it("undoes a batch", async () => {
    mocks.apiFetch.mockResolvedValue({ moves: 5, investments: 1 });
    expect(await undoInvestmentImportAction(BATCH)).toEqual({ ok: true, data: { moves: 5, investments: 1 } });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/investments/imports/${BATCH}`, { method: "DELETE" });
    expect(mocks.allow).not.toHaveBeenCalled();
  });

  it("answers the API's text when something later depends on the import", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(409, "Conflito", "Há movimentos mais novos que dependem desta importação."));
    expect(await undoInvestmentImportAction(BATCH)).toEqual({ ok: false, error: "Há movimentos mais novos que dependem desta importação." });
  });
});
