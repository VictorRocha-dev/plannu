import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));
vi.mock("next/navigation", () => nav);

import { ApiError } from "../src/server/api-client";
import { withApi } from "../src/server/api/page";

describe("withApi", () => {
  it("answers the page's own result", async () => {
    expect(await withApi(async (a: number) => a + 1)(1)).toBe(2);
  });

  it("sends a 401 to the login and a 404 to the not-found page", async () => {
    await expect(withApi(async () => Promise.reject(new ApiError(401, "x")))()).rejects.toThrow("redirect:/login");
    await expect(withApi(async () => Promise.reject(new ApiError(404, "x")))()).rejects.toThrow("not-found");
  });

  it("lets anything else reach the error boundary", async () => {
    const down = new ApiError(503, "x");
    await expect(withApi(async () => Promise.reject(down))()).rejects.toBe(down);
    const network = new TypeError("fetch failed");
    await expect(withApi(async () => Promise.reject(network))()).rejects.toBe(network);
  });
});
