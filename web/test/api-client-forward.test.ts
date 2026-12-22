import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }) }));
vi.mock("@/server/session-token", () => ({ currentTokens: async () => ({ accessToken: "token" }) }));

import { apiFetch } from "@/server/api-client";

describe("apiFetch forwards the buyer's address on payment calls only, with the secret of the server", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const sent = () => new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);

  it("sends the address our proxy saw and the proof", async () => {
    vi.stubEnv("PLANNU_BFF_SECRET", "s3cret");
    await apiFetch("/billing/subscribe", { method: "POST", json: { plan: "MONTHLY" } });
    expect(sent().get("X-Plannu-Client-IP")).toBe("203.0.113.9");
    expect(sent().get("X-Plannu-Bff-Proof")).toBe("s3cret");
  });

  it("sends nothing without the secret, or on other paths", async () => {
    await apiFetch("/billing/subscribe", { method: "POST", json: {} });
    expect(sent().get("X-Plannu-Client-IP")).toBeNull();
    fetchMock.mockClear();
    vi.stubEnv("PLANNU_BFF_SECRET", "s3cret");
    await apiFetch("/accounts", { method: "POST", json: {} });
    expect(sent().get("X-Plannu-Client-IP")).toBeNull();
    expect(sent().get("X-Plannu-Bff-Proof")).toBeNull();
  });
});
