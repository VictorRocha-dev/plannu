import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endSessionUrl, type KeycloakTokens, needsRefresh, signInAllowed, tokensFromAccount, withFreshTokens } from "@/server/auth-keycloak";

const NOW = 1_800_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
  process.env.AUTH_KEYCLOAK_ISSUER = "http://localhost:8180/realms/plannu/";
  process.env.AUTH_KEYCLOAK_ID = "plannu-web";
  process.env.AUTH_KEYCLOAK_SECRET = "s3cret";
});
afterEach(() => {
  vi.useRealTimers();
  (globalThis as { plannuRefreshes?: Map<string, unknown> }).plannuRefreshes?.clear();
});

const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("sign-in rules", () => {
  const allow = async (email: string | null | undefined) => email === "a@b.com";
  it("needs a verified e-mail that the rules accept", async () => {
    expect(await signInAllowed({ email: "a@b.com", email_verified: true }, allow)).toBe(true);
    expect(await signInAllowed({ email: "a@b.com", email_verified: false }, allow)).toBe(false);
    expect(await signInAllowed({ email: "a@b.com" }, allow)).toBe(false);
    expect(await signInAllowed({ email: "x@b.com", email_verified: true }, allow)).toBe(false);
    expect(await signInAllowed(undefined, allow)).toBe(false);
  });
});

describe("tokens in the JWT", () => {
  it("come from the account on sign-in", () => {
    expect(tokensFromAccount({ access_token: "a", refresh_token: "r", id_token: "i", expires_at: NOW + 300 })).toEqual({ accessToken: "a", refreshToken: "r", idToken: "i", expiresAt: NOW + 300, error: undefined });
  });

  it("are due for renewal 30 seconds before they expire", () => {
    expect(needsRefresh({ expiresAt: NOW + 31 }, NOW)).toBe(false);
    expect(needsRefresh({ expiresAt: NOW + 30 }, NOW)).toBe(true);
    expect(needsRefresh({}, NOW)).toBe(true);
  });
});

describe("refresh token rotation", () => {
  const expired: KeycloakTokens = { accessToken: "old", refreshToken: "r1", idToken: "i1", expiresAt: NOW - 1 };

  it("leaves a valid token alone", async () => {
    const fetchImpl = vi.fn();
    const token = { ...expired, expiresAt: NOW + 200 };
    expect(await withFreshTokens(token, fetchImpl)).toBe(token);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("asks the token endpoint for new tokens and keeps the rotated refresh token", async () => {
    const fetchImpl = answer({ access_token: "new", refresh_token: "r2", id_token: "i2", expires_in: 300 });
    const token = await withFreshTokens({ ...expired, sub: "u1" } as KeycloakTokens, fetchImpl);
    expect(token).toMatchObject({ sub: "u1", accessToken: "new", refreshToken: "r2", idToken: "i2", expiresAt: NOW + 300, error: undefined });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8180/realms/plannu/protocol/openid-connect/token");
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(Object.fromEntries(body)).toEqual({ client_id: "plannu-web", client_secret: "s3cret", grant_type: "refresh_token", refresh_token: "r1" });
  });

  it("keeps the old refresh token when none comes back", async () => {
    const token = await withFreshTokens({ ...expired }, answer({ access_token: "new", expires_in: 60 }));
    expect(token).toMatchObject({ accessToken: "new", refreshToken: "r1", expiresAt: NOW + 60 });
  });

  it("uses a rotated token once: concurrent callers share the same call", async () => {
    const fetchImpl = answer({ access_token: "new", refresh_token: "r2", expires_in: 300 });
    const [a, b] = await Promise.all([withFreshTokens({ ...expired }, fetchImpl), withFreshTokens({ ...expired }, fetchImpl)]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a.accessToken).toBe("new");
    expect(b.refreshToken).toBe("r2");
    // The old cookie, a moment later, still gets the result of that refresh.
    await withFreshTokens({ ...expired }, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("marks the session with an error when Keycloak refuses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await withFreshTokens({ ...expired }, answer({ error: "invalid_grant" }, 400));
    expect(token.error).toBe("RefreshTokenError");
    // Already failed: no new attempt.
    const fetchImpl = vi.fn();
    expect(await withFreshTokens(token, fetchImpl)).toBe(token);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("marks the session with an error when Keycloak cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await withFreshTokens({ ...expired }, vi.fn(async () => Promise.reject(new Error("down"))));
    expect(token.error).toBe("RefreshTokenError");
  });
});

describe("logout URL", () => {
  it("carries the id token hint and where to come back", () => {
    const url = new URL(endSessionUrl({ issuer: "http://localhost:8180/realms/plannu", clientId: "plannu-web", idToken: "tok", postLogoutRedirectUri: "http://localhost:5175/login" }));
    expect(url.pathname).toBe("/realms/plannu/protocol/openid-connect/logout");
    expect(url.searchParams.get("id_token_hint")).toBe("tok");
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:5175/login");
    expect(url.searchParams.get("client_id")).toBe("plannu-web");
  });

  it("works without an id token (Keycloak then asks to confirm)", () => {
    expect(endSessionUrl({ issuer: "http://k/realms/p", clientId: "c", postLogoutRedirectUri: "http://x/login" })).not.toContain("id_token_hint");
  });
});
