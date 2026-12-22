import { beforeEach, describe, expect, it, vi } from "vitest";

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
  return { apiFetch: vi.fn(), ApiError, requireUser: vi.fn(), revalidatePath: vi.fn() };
});
vi.mock("../src/server/api-client", () => ({ apiFetch: mocks.apiFetch, ApiError: mocks.ApiError }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));

import { readWatchlist } from "../src/server/api/watchlist";
import { addFavoriteAction, deleteWatchFolderAction, removeFavoriteAction, saveWatchFolderAction, setFavoriteFoldersAction } from "../src/server/api/watchlist-actions";

const FAVORITE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FOLDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FOLDER_2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("readWatchlist", () => {
  const payload = {
    folders: [{ id: FOLDER, name: "Dividendos" }],
    favorites: [
      { id: FAVORITE, assetClass: "FII", symbol: "HGLG11", name: "CSHG Logística", folderIds: [FOLDER], quote: { price: 160.5, previous: 159, at: "2026-12-18T20:00:00Z" }, stale: true },
      { id: FOLDER_2, assetClass: "CRYPTO", symbol: "BTC", name: "Bitcoin", folderIds: [], quote: null, stale: false },
    ],
  };

  it("maps favorites and folders to the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue(payload);
    expect(await readWatchlist(false)).toEqual({
      folders: [{ id: FOLDER, name: "Dividendos" }],
      favorites: [
        { id: FAVORITE, class: "fii", symbol: "HGLG11", name: "CSHG Logística", folder_ids: [FOLDER], quote: { price: 160.5, previous: 159, at: "2026-12-18T20:00:00Z" }, stale: true },
        { id: FOLDER_2, class: "crypto", symbol: "BTC", name: "Bitcoin", folder_ids: [], quote: null, stale: false },
      ],
    });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/watchlist");
  });

  it("asks the market for new prices only when told to", async () => {
    mocks.apiFetch.mockResolvedValue({ folders: [], favorites: [] });
    expect(await readWatchlist(true)).toEqual({ folders: [], favorites: [] });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/watchlist?refresh=true");
  });
});

describe("favorites", () => {
  it("follows a paper and answers the id (the existing one when already followed)", async () => {
    mocks.apiFetch.mockResolvedValue({ id: FAVORITE });
    expect(await addFavoriteAction({ class: "fii", symbol: "HGLG11", name: " CSHG Logística " })).toEqual({ ok: true, data: FAVORITE });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/watchlist", { method: "POST", json: { assetClass: "FII", symbol: "HGLG11", name: "CSHG Logística" } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("shows the API's message for a paper that is not in the search", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(400, "Dados inválidos", "Dados inválidos.", undefined, { errors: [{ field: "symbol", message: "Escolha um investimento da busca." }] }));
    expect(await addFavoriteAction({ class: "stock", symbol: "!!", name: "x" })).toEqual({ ok: false, error: "Escolha um investimento da busca." });
  });

  it("stops following", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await removeFavoriteAction(FAVORITE)).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/watchlist/${FAVORITE}`, { method: "DELETE" });
  });

  it("replaces the folders of a favorite", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await setFavoriteFoldersAction(FAVORITE, [FOLDER, FOLDER, FOLDER_2])).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/watchlist/${FAVORITE}/folders`, { method: "PUT", json: { folderIds: [FOLDER, FOLDER_2] } });
  });
});

describe("folders", () => {
  it("creates a folder and answers its id", async () => {
    mocks.apiFetch.mockResolvedValue({ id: FOLDER });
    expect(await saveWatchFolderAction(" Dividendos ")).toEqual({ ok: true, data: FOLDER });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/watchlist/folders", { method: "POST", json: { name: "Dividendos" } });
  });

  it("renames a folder and answers the same id", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await saveWatchFolderAction("Renda", FOLDER)).toEqual({ ok: true, data: FOLDER });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/watchlist/folders/${FOLDER}`, { method: "PATCH", json: { name: "Renda" } });
  });

  it("shows the API's message for a name already taken", async () => {
    mocks.apiFetch.mockRejectedValue(new mocks.ApiError(409, "Conflito", "Já existe uma pasta com esse nome."));
    expect(await saveWatchFolderAction("Renda")).toEqual({ ok: false, error: "Já existe uma pasta com esse nome." });
  });

  it("deletes a folder", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await deleteWatchFolderAction(FOLDER)).toEqual({ ok: true, data: undefined });
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/watchlist/folders/${FOLDER}`, { method: "DELETE" });
  });
});
