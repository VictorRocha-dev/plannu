import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ tokens: { accessToken: "at-1" } as { accessToken?: string; error?: string } | null }));
vi.mock("@/server/session-token", () => ({ currentTokens: async () => mocks.tokens }));
const { ApiError, apiFetch } = await import("@/server/api-client");

const json = (body: unknown, init: ResponseInit = {}, type = "application/json") => new Response(JSON.stringify(body), { ...init, headers: { "content-type": type } });

beforeEach(() => {
  mocks.tokens = { accessToken: "at-1" };
  delete process.env.API_URL;
});
afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("sends the bearer token and JSON to API_URL (default localhost:8080)", async () => {
    const fetchMock = vi.fn(async () => json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await apiFetch("/v1/things", { method: "POST", json: { a: 1 } })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8080/v1/things");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer at-1");
    expect(headers.get("content-type")).toBe("application/json");
    expect(init.body).toBe('{"a":1}');
  });

  it("uses API_URL without a trailing slash", async () => {
    process.env.API_URL = "https://api.example.com/";
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await apiFetch("/x")).toBeUndefined();
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("https://api.example.com/x");
  });

  it("maps problem+json to ApiError", async () => {
    vi.stubGlobal("fetch", async () => json({ type: "urn:plannu:invalid", title: "Invalid", status: 422, detail: "Name is required", errors: [{ field: "name" }] }, { status: 422 }, "application/problem+json"));
    const error = await apiFetch("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, title: "Invalid", detail: "Name is required", type: "urn:plannu:invalid", extensions: { errors: [{ field: "name" }] } });
  });

  it("falls back to the status when the error is not a problem", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502, statusText: "Bad Gateway", headers: { "content-type": "text/html" } }));
    await expect(apiFetch("/x")).rejects.toMatchObject({ status: 502, title: "Bad Gateway" });
  });

  it("refuses without a usable session or with a path that could leave the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mocks.tokens = null;
    await expect(apiFetch("/x")).rejects.toMatchObject({ status: 401 });
    mocks.tokens = { accessToken: "a", error: "RefreshTokenError" };
    await expect(apiFetch("/x")).rejects.toMatchObject({ status: 401 });
    mocks.tokens = { accessToken: "a" };
    await expect(apiFetch("//evil.com/x")).rejects.toThrow();
    await expect(apiFetch("https://evil.com/x")).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
