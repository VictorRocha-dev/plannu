import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoToken, requestDemoToken } from "@/server/demo";

beforeEach(() => {
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://id.example.com/realms/plannu/");
  vi.stubEnv("DEMO_CLIENT_SECRET", "shh");
  vi.stubEnv("DEMO_CLIENT_ID", "");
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
    expect(token.expiresAt).toBe(10 + 60);
  });

  it("fails when Keycloak refuses or answers without a token", async () => {
    await expect(requestDemoToken((async () => new Response("{}", { status: 401 })) as typeof fetch)).rejects.toThrow("refused the demo token (401)");
    await expect(requestDemoToken((async () => Response.json({})) as typeof fetch)).rejects.toThrow("refused the demo token (200)");
    await expect(requestDemoToken((async () => new Response("<html>", { status: 502 })) as typeof fetch)).rejects.toThrow("(502)");
  });
});

describe("demoToken", () => {
  const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("is asked for once for every visit, and again only when it is about to run out", async () => {
    const request = vi.fn(async () => ({ accessToken: `tok-${request.mock.calls.length}`, expiresAt: inSeconds(1800) }));
    const together = await Promise.all([demoToken(request), demoToken(request), demoToken(request)]);
    expect(together.map((token) => token.accessToken)).toEqual(["tok-1", "tok-1", "tok-1"]);

    vi.advanceTimersByTime(1700_000);
    expect((await demoToken(request)).accessToken).toBe("tok-1");
    vi.advanceTimersByTime(50_000);
    const renewed = await Promise.all([demoToken(request), demoToken(request)]);
    expect(renewed.map((token) => token.accessToken)).toEqual(["tok-2", "tok-2"]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not keep a failure: the next page asks again", async () => {
    vi.setSystemTime(new Date("2031-01-01T00:00:00Z"));
    await expect(demoToken(async () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect((await demoToken(async () => ({ accessToken: "back", expiresAt: inSeconds(1800) }))).accessToken).toBe("back");
  });
});
