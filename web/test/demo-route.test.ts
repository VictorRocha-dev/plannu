import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as null | { user?: { id: string }; error?: string; demo?: boolean }, token: vi.fn() }));
vi.mock("@/auth", () => ({ auth: async () => mocks.session }));
vi.mock("@/server/demo", async (original) => ({ ...(await original<typeof import("@/server/demo")>()), requestDemoToken: mocks.token }));

const { GET } = await import("@/app/demo/route");

let address = 0;
const open = (headers: Record<string, string> = {}) => GET(new NextRequest("http://localhost:5175/demo", { headers: { "x-forwarded-for": `10.9.0.${++address}`, ...headers } }));

beforeEach(() => {
  mocks.session = null;
  mocks.token.mockReset().mockResolvedValue({ accessToken: "tok", expiresAt: Math.floor(Date.now() / 1000) + 1800 });
  vi.stubEnv("AUTH_URL", "http://localhost:5175");
  vi.stubEnv("AUTH_SECRET", "route-test-secret");
  vi.stubEnv("DEMO_CLIENT_SECRET", "shh");
});

describe("GET /demo", () => {
  it("opens the demo: a session cookie and the home page", async () => {
    const response = await open();

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:5175/");
    const cookie = response.cookies.get("authjs.session-token");
    expect(cookie?.value).toBeTruthy();
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(response.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
  });

  it("marks the cookie secure on https", async () => {
    vi.stubEnv("AUTH_URL", "https://plannu.example");
    const response = await open();
    expect(response.cookies.get("__Secure-authjs.session-token")).toBeTruthy();
    expect(response.headers.get("set-cookie")).toMatch(/Secure/i);
    expect(response.headers.get("location")).toBe("https://plannu.example/");
  });

  it("does nothing, and logs nobody out, when someone is signed in", async () => {
    mocks.session = { user: { id: "a-real-user" } };
    const response = await open();
    expect(response.headers.get("location")).toBe("http://localhost:5175/");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.token).not.toHaveBeenCalled();
  });

  it("gives a new visit when the last one ran out", async () => {
    mocks.session = { user: { id: "plannu-demo-visitor" }, error: "RefreshTokenError", demo: true };
    const response = await open();
    expect(response.cookies.get("authjs.session-token")?.value).toBeTruthy();
  });

  it("comes back to the page the visit was on, never to another site", async () => {
    const back = await GET(new NextRequest("http://localhost:5175/demo?callbackUrl=%2Flancamentos", { headers: { "x-forwarded-for": "10.8.0.1" } }));
    expect(back.headers.get("location")).toBe("http://localhost:5175/lancamentos");
    const elsewhere = await GET(new NextRequest("http://localhost:5175/demo?callbackUrl=https%3A%2F%2Fevil.example", { headers: { "x-forwarded-for": "10.8.0.2" } }));
    expect(elsewhere.headers.get("location")).toBe("http://localhost:5175/");
  });

  it("is only a way home where the demo is off", async () => {
    vi.stubEnv("DEMO_CLIENT_SECRET", "");
    const response = await open();
    expect(response.headers.get("location")).toBe("http://localhost:5175/");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.token).not.toHaveBeenCalled();
  });

  it("limits how often one address can ask for a visit", async () => {
    const same = { "x-forwarded-for": "10.77.0.1" };
    const answers = [];
    for (let i = 0; i < 21; i++) answers.push(await open(same));
    expect(answers.slice(0, 20).every((response) => response.headers.get("location") === "http://localhost:5175/")).toBe(true);
    // Past the limit the visitor lands on the login page with a message, never on a bare error page.
    expect(answers[20].status).toBe(307);
    expect(answers[20].headers.get("location")).toBe("http://localhost:5175/login?error=TooMany");
    expect(answers[20].headers.get("set-cookie")).toBeNull();
  });

  it("goes to the login page with an error when Keycloak does not give the token", async () => {
    mocks.token.mockRejectedValue(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await open();
    expect(response.headers.get("location")).toBe("http://localhost:5175/login?error=Demo");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
