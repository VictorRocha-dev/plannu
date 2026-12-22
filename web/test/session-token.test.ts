import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), withFreshTokens: vi.fn(), cookie: "", headersFail: false }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (mocks.headersFail) throw new Error("headers() inside after()");
    return new Headers(mocks.cookie ? { cookie: mocks.cookie } : {});
  },
}));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
vi.mock("@/server/auth-keycloak", () => ({ withFreshTokens: mocks.withFreshTokens }));
const { currentTokens } = await import("@/server/session-token");

const URL_OF_ISSUER = "http://127.0.0.1:9/token";
const fetchMock = vi.fn(async () => Response.json({ access_token: "test-token" }));

beforeEach(() => {
  delete (globalThis as { plannuTestToken?: unknown }).plannuTestToken;
  mocks.cookie = "";
  mocks.headersFail = false;
  fetchMock.mockClear();
  mocks.getToken.mockReset().mockResolvedValue({ accessToken: "cookie-token", refreshToken: "r", expiresAt: 1 });
  mocks.withFreshTokens.mockReset().mockImplementation(async (t: unknown) => t);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("E2E_TOKEN_URL", URL_OF_ISSUER);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("currentTokens", () => {
  it("reads the session cookie and ignores E2E_TOKEN_URL when the sign-in is not bypassed", async () => {
    vi.stubEnv("AUTH_DISABLED", "");
    expect((await currentTokens())?.accessToken).toBe("cookie-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores E2E_TOKEN_URL in production even with AUTH_DISABLED", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect((await currentTokens())?.accessToken).toBe("cookie-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores E2E_TOKEN_URL on Vercel", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("VERCEL", "1");
    expect((await currentTokens())?.accessToken).toBe("cookie-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("takes the token from the URL when bypassed and the variable is set, and reuses it for a minute", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    expect(await currentTokens()).toEqual({ accessToken: "test-token" });
    await currentTokens();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(URL_OF_ISSUER, { cache: "no-store" });
    expect(mocks.getToken).not.toHaveBeenCalled();
  });

  it("asks the issuer for the user the harness cookie names, each one with its own token", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    mocks.cookie = "a=b; plannu-e2e-user=admin";
    await currentTokens();
    expect(fetchMock).toHaveBeenLastCalledWith(`${URL_OF_ISSUER}?user=admin`, { cache: "no-store" });
    mocks.cookie = "plannu-e2e-user=unpaid";
    await currentTokens();
    expect(fetchMock).toHaveBeenLastCalledWith(`${URL_OF_ISSUER}?user=unpaid`, { cache: "no-store" });
    mocks.cookie = "";
    await currentTokens();
    expect(fetchMock).toHaveBeenLastCalledWith(URL_OF_ISSUER, { cache: "no-store" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("still answers where headers() is not allowed (inside after(), as the market refresh runs), as the default user", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    mocks.headersFail = true;
    expect(await currentTokens()).toEqual({ accessToken: "test-token" });
    expect(fetchMock).toHaveBeenLastCalledWith(URL_OF_ISSUER, { cache: "no-store" });
  });

  it("ignores a user it does not know, and the cookie when the sign-in is not bypassed", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    mocks.cookie = "plannu-e2e-user=root";
    await currentTokens();
    expect(fetchMock).toHaveBeenLastCalledWith(URL_OF_ISSUER, { cache: "no-store" });
    vi.stubEnv("AUTH_DISABLED", "");
    mocks.cookie = "plannu-e2e-user=admin";
    expect((await currentTokens())?.accessToken).toBe("cookie-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses the cookie when bypassed without the variable", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("E2E_TOKEN_URL", "");
    expect((await currentTokens())?.accessToken).toBe("cookie-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails loudly when the issuer does not answer", async () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 500 }));
    await expect(currentTokens()).rejects.toThrow("E2E_TOKEN_URL answered 500");
  });
});
