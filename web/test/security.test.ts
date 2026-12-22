import { safeCallbackUrl } from "../src/server/auth-mode";
import { describe, expect, it, vi } from "vitest";
import { memoryRateLimiter } from "@/server/rate-limit";

vi.mock("@/auth", () => ({ auth: async () => null }));
const { contentSecurityPolicy } = await import("@/proxy");

describe("rate limit", () => {
  it("allows up to the limit in a window, then again in the next one", () => {
    const limiter = memoryRateLimiter({ limit: 2, windowMs: 1000 });
    expect([limiter.take("a", 0), limiter.take("a", 10), limiter.take("a", 20)]).toEqual([true, true, false]);
    expect(limiter.take("b", 20)).toBe(true);
    expect(limiter.take("a", 1000)).toBe(true);
  });

  it("forgets old keys when full", () => {
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    limiter.take("a", 0);
    limiter.take("b", 0);
    expect(limiter.take("c", 2000)).toBe(true);
    expect(limiter.take("a", 2000)).toBe(true);
  });

  it("never forgets a key at its limit to make room for new ones", () => {
    const limiter = memoryRateLimiter({ limit: 2, windowMs: 1000, maxKeys: 2 });
    limiter.take("me", 0);
    limiter.take("me", 0);
    for (let i = 0; i < 50; i++) limiter.take(`flood-${i}`, 1);
    expect(limiter.take("me", 2)).toBe(false);
  });
});

describe("content security policy", () => {
  it("allows only this request's scripts and no framing", () => {
    const policy = contentSecurityPolicy("abc", false);
    expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(contentSecurityPolicy("abc", true)).toContain("'unsafe-eval'");
  });
});

describe("the address to go to after signing in", () => {
  it("stays on this site", () => {
    for (const path of ["/", "/contas", "/lancamentos?mes=2026-12#fim"]) expect(safeCallbackUrl(path)).toBe(path);
  });

  it("refuses what a browser would read as another site", () => {
    for (const evil of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "\\\\evil.com", "https://evil.com", "javascript:alert(1)", "", undefined, null]) expect(safeCallbackUrl(evil)).toBe("/");
  });
});
