import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), allow: vi.fn() }));
vi.mock("@/server/session", async (original) => ({ ...(await original<typeof import("@/server/session")>()), requireUser: mocks.requireUser }));
vi.mock("@/server/rate-limit", async (original) => ({ ...(await original<typeof import("@/server/rate-limit")>()), allow: mocks.allow }));
vi.mock("@/auth", () => ({ auth: async () => null }));

const { authorize } = await import("@/server/route-guard");
const { UnauthorizedError } = await import("@/server/session");
const { DEMO_USER_ID } = await import("@/server/demo");

const request = (headers: Record<string, string> = {}) => new Request("http://plannu.test/api/x", { headers });

describe("route handler guard", () => {
  beforeEach(() => {
    mocks.requireUser.mockReset();
    mocks.allow.mockReset().mockReturnValue(true);
  });

  it("answers 401 in Portuguese without touching the limiter when nobody is signed in", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthorizedError("signed-out"));
    const { denied, user } = await authorize(request(), "upload");
    expect(user).toBeUndefined();
    expect(denied?.status).toBe(401);
    expect(await denied?.json()).toEqual({ error: "Não autenticado." });
    expect(mocks.allow).not.toHaveBeenCalled();
  });

  it("lets an unexpected failure through as an error instead of hiding it as a 401", async () => {
    mocks.requireUser.mockRejectedValue(new Error("api down"));
    await expect(authorize(request())).rejects.toThrow("api down");
  });

  it("returns the user, and checks no limit when the route has none", async () => {
    mocks.requireUser.mockResolvedValue({ userId: "u1", email: "a@example.com" });
    const result = await authorize(request());
    expect(result.user).toEqual({ userId: "u1", email: "a@example.com" });
    expect(mocks.allow).not.toHaveBeenCalled();
  });

  it("passes the options on, so an account waiting for deletion can still download", async () => {
    mocks.requireUser.mockResolvedValue({ userId: "u1", email: "a@example.com" });
    await authorize(request(), undefined, { allowDeleting: true });
    expect(mocks.requireUser).toHaveBeenCalledWith({ allowDeleting: true });
  });

  it("answers 429 with Retry-After when the limit is over", async () => {
    mocks.requireUser.mockResolvedValue({ userId: "u1", email: "a@example.com" });
    mocks.allow.mockReturnValue(false);
    const { denied } = await authorize(request({ "x-forwarded-for": "203.0.113.9" }), "import");
    expect(denied?.status).toBe(429);
    expect(denied?.headers.get("Retry-After")).toBe("60");
  });

  it("counts a real person by user and address, but the shared demo user only by address", async () => {
    mocks.requireUser.mockResolvedValue({ userId: "u1", email: "a@example.com" });
    await authorize(request({ "x-forwarded-for": "203.0.113.9" }), "market");
    expect(mocks.allow.mock.calls[0][1][0]).toBe("u1");

    mocks.requireUser.mockResolvedValue({ userId: DEMO_USER_ID, email: "demo@example.com" });
    await authorize(request({ "x-forwarded-for": "203.0.113.9" }), "market");
    expect(mocks.allow.mock.calls[1][1][0]).toBeNull();
    expect(mocks.allow.mock.calls[1][1][1]).toBe(mocks.allow.mock.calls[0][1][1]);
  });
});

describe("proxy", () => {
  beforeAll(() => {
    vi.stubEnv("AUTH_SECRET", "test-secret-test-secret-test-secret");
    vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://id.example/realms/plannu");
    vi.stubEnv("AUTH_DISABLED", "");
  });
  afterAll(() => vi.unstubAllEnvs());
  const nextRequest = (path: string) => new NextRequest(new URL(path, "http://plannu.test"));

  it("lets the public pages through with a Content-Security-Policy that carries a fresh nonce each time", async () => {
    const { default: proxy } = await import("@/proxy");
    const a = await proxy(nextRequest("/precos"), {} as never);
    const b = await proxy(nextRequest("/precos"), {} as never);
    const policy = a!.headers.get("Content-Security-Policy")!;
    expect(policy).toContain("frame-ancestors 'none'");
    const nonce = (p: string) => /'nonce-([^']+)'/.exec(p)![1];
    expect(nonce(policy)).not.toBe(nonce(b!.headers.get("Content-Security-Policy")!));
    expect(a!.headers.get("x-middleware-request-x-pathname")).toBe("/precos");
    expect(a!.headers.get("x-middleware-request-x-nonce")).toBe(nonce(policy));
  });

  it.each(["/", "/login", "/demo", "/termos", "/privacidade", "/sitemap.xml", "/robots.txt", "/manifest.webmanifest"])("%s is open to a visitor", async (path) => {
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(nextRequest(path), {} as never);
    expect(response!.status).toBe(200);
    expect(response!.headers.get("location")).toBeNull();
  });

  it("does not put a page policy on Auth.js and the other /api answers", async () => {
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(nextRequest("/api/auth/session"), {} as never);
    expect(response!.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("sends a visitor without a session from a private page to the login and back again", async () => {
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(nextRequest("/lancamentos?mes=2026-12"), {} as never);
    expect(response!.status).toBeGreaterThanOrEqual(300);
    const to = new URL(response!.headers.get("location")!);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("callbackUrl")).toBe("/lancamentos?mes=2026-12");
  });

  it("answers 401 JSON, not a redirect, to a private /api call without a session", async () => {
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(nextRequest("/api/export"), {} as never);
    expect(response!.status).toBe(401);
    expect(await response!.json()).toEqual({ error: "Não autenticado." });
  });
});
