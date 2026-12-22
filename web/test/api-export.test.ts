import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ currentTokens: vi.fn() }));
vi.mock("../src/server/session-token", () => ({ currentTokens: mocks.currentTokens }));

import { exportDataArchive, exportTransactionsCsv } from "../src/server/api/export";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_URL", "http://api.test/");
  mocks.currentTokens.mockResolvedValue({ accessToken: "token-123" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("export of the transactions", () => {
  it("streams the CSV with the user's token and the old file name", async () => {
    fetchMock.mockResolvedValue(new Response("\uFEFFData;Descrição\r\n", { status: 200, headers: { "Content-Type": "text/csv" } }));
    const response = await exportTransactionsCsv();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/export/transactions");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token-123");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="plannu-lancamentos.csv"');
    expect([...new Uint8Array(await response.arrayBuffer())].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
  });
});

describe("export of the data", () => {
  it("streams the ZIP named after the day, without caching", async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 }));
    const response = await exportDataArchive(new Date("2026-12-21T22:00:00Z"));
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/export/data");
    expect(response.headers.get("Content-Type")).toBe("application/zip");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="plannu-meus-dados-2026-12-21.zip"');
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([80, 75, 3, 4]);
  });
});

describe("when the export cannot be made", () => {
  it("answers 401 without calling the API when there is no session", async () => {
    mocks.currentTokens.mockResolvedValue(null);
    const response = await exportDataArchive();
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Não autenticado." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 401 when the token could not be refreshed", async () => {
    mocks.currentTokens.mockResolvedValue({ accessToken: "old", error: "RefreshTokenError" });
    expect((await exportTransactionsCsv()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the rate limit answer and hides other failures behind a generic message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    const limited = await exportDataArchive();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "Muitas tentativas. Espere um pouco e tente de novo." });
    fetchMock.mockResolvedValueOnce(new Response("stack trace", { status: 500 }));
    const failed = await exportDataArchive();
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: "Não foi possível gerar o arquivo. Tente de novo." });
  });

  it("answers 502 when the API cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect((await exportTransactionsCsv()).status).toBe(502);
  });
});
