import { describe, expect, it } from "vitest";
import { authConfig } from "@/auth.config";
import { settingsTabsFor } from "@/config/navigation";
import { DEMO_READ_ONLY_CODE, DEMO_READ_ONLY_MESSAGE } from "@/features/demo/messages";
import { apiWrite, isDemoReadOnly, isSubscriptionRequired, SUBSCRIPTION_REQUIRED_MESSAGE } from "@/server/api/action";
import { ApiError } from "@/server/api-client";
import { vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/server/session", () => ({ requireUser: async () => ({}), UnauthorizedError: class extends Error {} }));
vi.mock("@/server/session-token", () => ({ currentTokens: vi.fn() }));

const jwt = authConfig.callbacks.jwt as unknown as (p: { token: Record<string, unknown>; account?: null }) => Promise<Record<string, unknown>>;
const session = authConfig.callbacks.session as unknown as (p: { session: { user: Record<string, unknown> }; token: Record<string, unknown> }) => Record<string, unknown>;
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe("the session of a demo visit", () => {
  it("is kept while its token lives", async () => {
    const token = { sub: "d", demo: true, accessToken: "t", expiresAt: nowSeconds() + 600 };
    expect(await jwt({ token })).toBe(token);
  });

  it("ends when its token runs out: there is no refresh token to ask for another", async () => {
    const out = await jwt({ token: { sub: "d", demo: true, accessToken: "t", expiresAt: nowSeconds() - 5 } });
    expect(out.error).toBe("RefreshTokenError");
  });

  it("tells the app it is the demo, and only then", () => {
    const base = { user: {} as Record<string, unknown> };
    expect(session({ session: { ...base }, token: { sub: "d", demo: true } }).demo).toBe(true);
    expect(session({ session: { ...base }, token: { sub: "u" } }).demo).toBe(false);
  });
});

describe("the demo's own 402", () => {
  const demo = new ApiError(402, "Payment Required", "Esta é uma demonstração. Nada é salvo.", undefined, { code: DEMO_READ_ONLY_CODE });
  const subscription = new ApiError(402, "Payment Required", "Assine.", undefined, { code: "subscription_required" });

  it("is not a subscription problem", () => {
    expect(isDemoReadOnly(demo)).toBe(true);
    expect(isSubscriptionRequired(demo)).toBe(false);
    expect(isDemoReadOnly(subscription)).toBe(false);
    expect(isSubscriptionRequired(subscription)).toBe(true);
    expect(isDemoReadOnly(new Error("x"))).toBe(false);
  });

  it("answers the demo message, not the invitation to subscribe", async () => {
    expect(await apiWrite(() => Promise.reject(demo))).toEqual({ ok: false, error: DEMO_READ_ONLY_MESSAGE });
    expect(await apiWrite(() => Promise.reject(subscription))).toEqual({ ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE });
  });
});

describe("the demo's settings", () => {
  it("has neither the plan nor Open Finance", () => {
    const hrefs = settingsTabsFor(true, true).map((tab) => tab.href);
    expect(hrefs).not.toContain("/assinatura");
    expect(hrefs).not.toContain("/open-finance");
    expect(hrefs).toContain("/contas");
    expect(settingsTabsFor(true).map((tab) => tab.href)).toContain("/assinatura");
    expect(settingsTabsFor(false).map((tab) => tab.href)).toContain("/open-finance");
  });
});
