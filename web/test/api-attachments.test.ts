import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn(), tokens: { accessToken: "at-1" } as { accessToken?: string; error?: string } | null }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/billing/access", () => ({ requireWritable: vi.fn(), subscriptionErrorMessage: () => null }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/session-token", () => ({ currentTokens: async () => mocks.tokens }));
vi.mock("../src/server/api-client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import * as a from "../src/server/api/attachments";
import { deleteAttachmentsAction, listAttachmentsAction } from "../src/server/api/attachments-actions";
import { query } from "../src/server/api/http";
import { apiRawFetch } from "../src/server/api-client";

const TX = "11111111-1111-4111-8111-111111111111";
const F1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const F2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const file = (over: Record<string, unknown> = {}) => ({ id: F1, transactionId: TX, name: "nota fiscal.pdf", mime: "application/pdf", size: 2048, createdAt: "2026-12-21T15:04:05Z", ...over });
const problem = (status: number, detail: string) => new Response(JSON.stringify({ title: "Erro", status, detail }), { status, headers: { "content-type": "application/problem+json" } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tokens = { accessToken: "at-1" };
  mocks.requireUser.mockResolvedValue({});
  delete process.env.API_URL;
});
afterEach(() => vi.unstubAllGlobals());

describe("query", () => {
  it("repeats lists, skips what is not set and answers nothing for an empty set", () => {
    expect(query({ ids: [F1, F2], a: undefined, b: null, n: 5, flag: true })).toBe(`?ids=${F1}&ids=${F2}&n=5&flag=true`);
    expect(query({ x: undefined })).toBe("");
  });
});

describe("apiRawFetch", () => {
  it("sends the bearer token and the raw body to API_URL, keeping the response unread", async () => {
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await apiRawFetch("/x", { method: "POST", body: new Uint8Array([1, 2, 3]), contentLength: 3, headers: { "X-File-Name": "a.png" } });
    expect(await response.json()).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/x");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer at-1");
    expect(headers.get("content-type")).toBe("application/octet-stream");
    expect(headers.get("content-length")).toBe("3");
    expect(headers.get("x-file-name")).toBe("a.png");
    expect(init.cache).toBe("no-store");
  });

  it("sends a stream half-duplex", async () => {
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    process.env.API_URL = "https://api.example.com/";
    await apiRawFetch("/x", { method: "POST", body: new Blob(["abc"]).stream() as ReadableStream<Uint8Array> });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { duplex?: string }];
    expect(url).toBe("https://api.example.com/x");
    expect(init.duplex).toBe("half");
  });

  it("maps a problem answer to ApiError and a plain one to its status", async () => {
    vi.stubGlobal("fetch", async () => problem(413, "Cada arquivo pode ter até 10 MB."));
    await expect(apiRawFetch("/x", { method: "POST", body: new Uint8Array(1) })).rejects.toMatchObject({ status: 413, detail: "Cada arquivo pode ter até 10 MB." });
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502, statusText: "Bad Gateway", headers: { "content-type": "text/html" } }));
    await expect(apiRawFetch("/x", { method: "GET" })).rejects.toMatchObject({ status: 502, title: "Bad Gateway" });
  });

  it("refuses without a session or with a path that could leave the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mocks.tokens = null;
    await expect(apiRawFetch("/x", { method: "GET" })).rejects.toMatchObject({ status: 401 });
    mocks.tokens = { accessToken: "at-1", error: "RefreshTokenError" };
    await expect(apiRawFetch("/x", { method: "GET" })).rejects.toMatchObject({ status: 401 });
    mocks.tokens = { accessToken: "at-1" };
    await expect(apiRawFetch("//evil.example/x", { method: "GET" })).rejects.toThrow("single '/'");
    await expect(apiRawFetch("https://evil.example/x", { method: "GET" })).rejects.toThrow("single '/'");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("attachments", () => {
  it("lists the files of a lançamento in the screens' shape", async () => {
    mocks.apiFetch.mockResolvedValue([file()]);
    expect(await a.listAttachments(TX)).toEqual([{ id: F1, transaction_id: TX, name: "nota fiscal.pdf", mime: "application/pdf", size: 2048, created_at: "2026-12-21T15:04:05Z" }]);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${TX}/attachments`);
  });

  it("leaves listed rows as they are: the API already counts their files", async () => {
    const rows = [{ id: TX, attachment_count: 2 }] as never[];
    expect(await a.withAttachmentCounts(rows)).toBe(rows);
  });

  it("saves a file as the raw body with its URL-encoded name", async () => {
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => Response.json(file({ name: "recibo é 1.png", mime: "image/png" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = await a.addAttachment({ transaction_id: TX, name: "recibo é 1.png", content: new Uint8Array([0x89, 0x50]) });
    expect(saved).toMatchObject({ id: F1, transaction_id: TX, name: "recibo é 1.png", mime: "image/png" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://localhost:8080/transactions/${TX}/attachments`);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(decodeURIComponent(headers.get("x-file-name")!)).toBe("recibo é 1.png");
    expect(headers.get("content-length")).toBe("2");
  });

  it("streams a body with the length the request declared", async () => {
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => Response.json(file(), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = new Blob(["%PDF-1.7"]).stream() as ReadableStream<Uint8Array>;
    await a.addAttachment({ transaction_id: TX, name: "a.pdf", content: body, content_length: 8 });
    const init = fetchMock.mock.calls[0][1] as unknown as RequestInit & { duplex?: string };
    expect(init.duplex).toBe("half");
    expect(new Headers(init.headers).get("content-length")).toBe("8");
  });

  it("passes on the API's refusal (type, size, count) as an ApiError", async () => {
    vi.stubGlobal("fetch", async () => problem(400, "Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF."));
    await expect(a.addAttachment({ transaction_id: TX, name: "x.exe", content: new Uint8Array([1]) })).rejects.toMatchObject({ status: 400, detail: "Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF." });
  });

  it("removes files by id in one call, and none without ids", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    await a.deleteAttachments(TX, [F1, F2]);
    expect(mocks.apiFetch).toHaveBeenCalledWith(`/transactions/${TX}/attachments?ids=${F1}&ids=${F2}`, { method: "DELETE" });
    mocks.apiFetch.mockClear();
    await a.deleteAttachments(TX, []);
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("streams a download with only the headers that keep the file inert", async () => {
    const upstream = new Response("%PDF-1.7", {
      headers: {
        "content-type": "application/pdf",
        "content-length": "8",
        "content-disposition": "inline; filename=\"nota.pdf\"; filename*=UTF-8''nota.pdf",
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'",
        "cache-control": "private, no-cache",
        "set-cookie": "a=b",
        "x-internal": "1",
      },
    });
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => upstream);
    vi.stubGlobal("fetch", fetchMock);
    const response = (await a.attachmentFile(F1))!;
    expect(fetchMock.mock.calls[0][0]).toBe(`http://localhost:8080/attachments/${F1}`);
    expect(new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get("authorization")).toBe("Bearer at-1");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("%PDF-1.7");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(response.headers.get("content-disposition")).toContain("filename*=UTF-8''nota.pdf");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("x-internal")).toBeNull();
  });

  it("asks the API to make the browser save it, answers null when the file is gone and rethrows the rest", async () => {
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () => new Response("x"));
    vi.stubGlobal("fetch", fetchMock);
    await a.attachmentFile(F1, { download: true });
    expect(fetchMock.mock.calls[0][0]).toBe(`http://localhost:8080/attachments/${F1}?download=1`);
    vi.stubGlobal("fetch", async () => problem(404, "Anexo não encontrado."));
    expect(await a.attachmentFile(F1)).toBeNull();
    vi.stubGlobal("fetch", async () => problem(500, "boom"));
    await expect(a.attachmentFile(F1)).rejects.toBeInstanceOf(ApiError);
  });
});

describe("attachment actions", () => {
  it("list without refreshing and answer the screens' rows", async () => {
    mocks.apiFetch.mockResolvedValue([file()]);
    expect(await listAttachmentsAction(TX)).toMatchObject({ ok: true, data: [{ id: F1, transaction_id: TX }] });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("remove files and answer null, as before", async () => {
    mocks.apiFetch.mockResolvedValue(undefined);
    expect(await deleteAttachmentsAction(TX, [F1])).toEqual({ ok: true, data: null });
  });

  it("show their own message when the API fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValue(new ApiError(500, "Boom"));
    expect(await listAttachmentsAction(TX)).toEqual({ ok: false, error: "Não foi possível carregar os anexos." });
    expect(await deleteAttachmentsAction(TX, [F1])).toEqual({ ok: false, error: "Não foi possível remover o anexo." });
    log.mockRestore();
  });
});
