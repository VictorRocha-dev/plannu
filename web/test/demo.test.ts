import { decode } from "next-auth/jwt";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_EMAIL, DEMO_USER_ID, demoEnabled, demoSessionCookie, requestDemoToken, sessionCookieName } from "@/server/demo";

const SECRET = "test-secret-for-the-demo-cookie";

beforeEach(() => {
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://id.example.com/realms/plannu/");
  vi.stubEnv("DEMO_CLIENT_SECRET", "shh");
  vi.stubEnv("DEMO_CLIENT_ID", "");
});

describe("the demo switch", () => {
  it("is on only where its secret is set", () => {
    expect(demoEnabled()).toBe(true);
    vi.stubEnv("DEMO_CLIENT_SECRET", "   ");
    expect(demoEnabled()).toBe(false);
    vi.stubEnv("DEMO_CLIENT_SECRET", "");
    expect(demoEnabled()).toBe(false);
  });
});

describe("requestDemoToken", () => {
  it("asks Keycloak for the client's own token (no user, no password) and times it", async () => {
    const fetchMock = vi.fn(async () => Response.json({ access_token: "tok", expires_in: 900 }));
    const token = await requestDemoToken(fetchMock as unknown as typeof fetch, 1_000);

    expect(token).toEqual({ accessToken: "tok", expiresAt: 1_900 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://id.example.com/realms/plannu/protocol/openid-connect/token");
    const body = new URLSearchParams(init.body as string);
    expect(Object.fromEntries(body)).toEqual({ grant_type: "client_credentials", client_id: "plannu-demo", client_secret: "shh" });
  });

  it("uses the client id of the environment when there is one", async () => {
    vi.stubEnv("DEMO_CLIENT_ID", "other-demo");
    const fetchMock = vi.fn(async () => Response.json({ access_token: "tok" }));
    const token = await requestDemoToken(fetchMock as unknown as typeof fetch, 10);
    expect(new URLSearchParams((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).get("client_id")).toBe("other-demo");
    expect(token.expiresAt).toBe(10 + 30 * 60);
  });

  it("fails when Keycloak refuses or answers without a token", async () => {
    await expect(requestDemoToken((async () => new Response("{}", { status: 401 })) as typeof fetch)).rejects.toThrow("refused the demo token (401)");
    await expect(requestDemoToken((async () => Response.json({})) as typeof fetch)).rejects.toThrow("refused the demo token (200)");
    await expect(requestDemoToken((async () => new Response("<html>", { status: 502 })) as typeof fetch)).rejects.toThrow("(502)");
  });
});

describe("demoSessionCookie", () => {
  const inAnHour = () => Math.floor(Date.now() / 1000) + 3600;

  it("is the encrypted Auth.js session of the demo, with the client's token and no refresh token", async () => {
    const cookie = await demoSessionCookie({ accessToken: "tok", expiresAt: inAnHour() }, false, SECRET);

    expect(cookie.name).toBe("authjs.session-token");
    expect(cookie.maxAge).toBe(30 * 60);
    const token = await decode({ token: cookie.value, secret: SECRET, salt: cookie.name });
    expect(token).toMatchObject({ sub: DEMO_USER_ID, email: DEMO_EMAIL, demo: true, accessToken: "tok" });
    expect(token).not.toHaveProperty("refreshToken");
  });

  it("uses the secure name on https and never lives longer than its token", async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const cookie = await demoSessionCookie({ accessToken: "tok", expiresAt }, true, SECRET);
    expect(cookie.name).toBe("__Secure-authjs.session-token");
    expect(sessionCookieName(true)).toBe(cookie.name);
    expect(cookie.maxAge).toBeGreaterThan(290);
    expect(cookie.maxAge).toBeLessThanOrEqual(300);
    // The salt is the cookie name: a cookie of one name does not open under the other.
    await expect(decode({ token: cookie.value, secret: SECRET, salt: "authjs.session-token" })).rejects.toThrow();
  });
});
