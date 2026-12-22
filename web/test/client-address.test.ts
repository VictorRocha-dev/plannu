import { afterEach, describe, expect, it, vi } from "vitest";
import { clientAddress } from "@/server/rate-limit";

const headers = (h: Record<string, string>) => new Headers(h);

describe("clientAddress", () => {
  it("takes the entry our own proxy wrote (the last), never one the caller made up", () => {
    expect(clientAddress(headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), 1)).toBe("203.0.113.9");
    expect(clientAddress(headers({ "x-forwarded-for": "203.0.113.9" }), 1)).toBe("203.0.113.9");
  });

  it("counts the configured number of trusted hops from the right", () => {
    const forwarded = headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9, 10.0.0.2" });
    expect(clientAddress(forwarded, 2)).toBe("203.0.113.9");
    expect(clientAddress(forwarded, 3)).toBe("6.6.6.6");
    expect(clientAddress(forwarded, 9)).toBe("6.6.6.6");
  });

  it("trusts no proxy at 0 hops", () => {
    expect(clientAddress(headers({ "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" }), 0)).toBeNull();
  });

  it("falls back to x-real-ip, and to nothing", () => {
    expect(clientAddress(headers({ "x-real-ip": "198.51.100.4" }), 1)).toBe("198.51.100.4");
    expect(clientAddress(headers({}), 1)).toBeNull();
  });

  describe("from the environment", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("defaults to one hop and reads PLANNU_TRUSTED_PROXY_HOPS", () => {
      const forwarded = headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9, 10.0.0.2" });
      expect(clientAddress(forwarded)).toBe("10.0.0.2");
      vi.stubEnv("PLANNU_TRUSTED_PROXY_HOPS", "2");
      expect(clientAddress(forwarded)).toBe("203.0.113.9");
      vi.stubEnv("PLANNU_TRUSTED_PROXY_HOPS", "nope");
      expect(clientAddress(forwarded)).toBe("10.0.0.2");
    });
  });
});
