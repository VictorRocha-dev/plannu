import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), currentTokens: vi.fn(), authorize: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_NOT_FOUND" });
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));
vi.mock("../src/server/session-token", () => ({ currentTokens: mocks.currentTokens }));
vi.mock("../src/server/route-guard", () => ({ authorize: mocks.authorize }));

import { ApiError } from "../src/server/api-client";
import { hasAdminRole, isAdmin, rolesOf } from "../src/server/admin-role";
import { adminPage, listAdminUsers, listCancellations, readServerStatus, readSubscriptionSummary } from "../src/server/api/admin";

const token = (claims: Record<string, unknown>) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ user: { userId: "u" } });
});

describe("the admin role in the token", () => {
  it("reads the realm roles of the roles claim", () => {
    expect(rolesOf(token({ roles: ["offline_access", "plannu-admin"] }))).toEqual(["offline_access", "plannu-admin"]);
    expect(hasAdminRole(token({ roles: ["plannu-admin"] }))).toBe(true);
  });

  it("is not admin without the role, with a look-alike, or with a claim that is not a list", () => {
    expect(hasAdminRole(token({ roles: ["plannu-admins", "admin"] }))).toBe(false);
    expect(hasAdminRole(token({ roles: "plannu-admin" }))).toBe(false);
    expect(hasAdminRole(token({ realm_access: { roles: ["plannu-admin"] } }))).toBe(false);
    expect(hasAdminRole(token({}))).toBe(false);
  });

  it("survives a token that is missing, malformed or not JSON", () => {
    for (const bad of [undefined, "", "abc", "a.b.c", "a..c"]) expect(rolesOf(bad), String(bad)).toEqual([]);
  });

  it("isAdmin reads the access token of the session, and is false without a session or when it fails", async () => {
    mocks.currentTokens.mockResolvedValueOnce({ accessToken: token({ roles: ["plannu-admin"] }) });
    expect(await isAdmin()).toBe(true);
    mocks.currentTokens.mockResolvedValueOnce({ accessToken: token({ roles: [] }) });
    expect(await isAdmin()).toBe(false);
    mocks.currentTokens.mockResolvedValueOnce(null);
    expect(await isAdmin()).toBe(false);
    mocks.currentTokens.mockRejectedValueOnce(new Error("issuer down"));
    expect(await isAdmin()).toBe(false);
  });
});

describe("admin adapters", () => {
  it("reads the summary with every status present and lowercase", async () => {
    mocks.apiFetch.mockResolvedValueOnce({
      byStatus: [
        { status: "ACTIVE", accounts: 41 },
        { status: "PAST_DUE", accounts: 3 },
      ],
      expectedMonthlyRevenueCents: 81590,
      periodsEndingInSevenDays: 2,
      newAccounts: [{ day: "2026-12-21", accounts: 4 }],
    });
    const summary = await readSubscriptionSummary();
    expect(mocks.apiFetch).toHaveBeenCalledWith("/admin/subscriptions/summary");
    expect(summary.byStatus).toMatchObject({ active: 41, past_due: 3, none: 0, canceled: 0, comp: 0, expired: 0 });
    expect(summary).toMatchObject({ expectedMonthlyCents: 81590, periodsEndingInSevenDays: 2, newAccounts: [{ day: "2026-12-21", accounts: 4 }] });
  });

  it("reads what people said when canceling, with the names the screens use", async () => {
    mocks.apiFetch.mockResolvedValueOnce([{ day: "2026-12-22", plan: "YEARLY", reason: "DID_NOT_LIKE", comment: "Faltou o app" }, { day: "2026-12-21" }]);
    expect(await listCancellations()).toEqual([
      { day: "2026-12-22", plan: "yearly", reason: "did_not_like", comment: "Faltou o app" },
      { day: "2026-12-21", plan: null, reason: null, comment: null },
    ]);
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/admin/subscriptions/cancellations");
  });

  it("asks for a page of people with the query only where it is set", async () => {
    mocks.apiFetch.mockResolvedValueOnce({
      items: [{ id: "1", name: "Marina Teixeira", email: "marina@exemplo.com", createdAt: "2026-12-01T12:00:00Z", lastSeenAt: null, plan: "MONTHLY", status: "ACTIVE", endsAt: null, transactions: 12, attachmentBytes: 0 }],
      total: 1,
      page: 0,
      size: 20,
    });
    const page = await listAdminUsers({ search: "  mari ", sort: "createdAt", order: "desc", page: 0, size: 20 });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/admin/users?search=mari&sort=createdAt&order=DESC&page=0&size=20");
    expect(page.items[0]).toMatchObject({ plan: "monthly", status: "active" });
    mocks.apiFetch.mockResolvedValueOnce({ items: [], total: 0, page: 0, size: 20 });
    await listAdminUsers({ search: "", sort: "name", order: "asc", page: 2, size: 20 });
    expect(mocks.apiFetch).toHaveBeenLastCalledWith("/admin/users?sort=name&order=ASC&page=2&size=20");
  });

  it("reads the server as the API sends it", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ version: "1.0.0" });
    expect(await readServerStatus()).toEqual({ version: "1.0.0" });
    expect(mocks.apiFetch).toHaveBeenCalledWith("/admin/server");
  });
});

describe("adminPage", () => {
  it("is the not-found page when the API says 403 (no plannu-admin in the token)", async () => {
    const page = adminPage(async () => {
      throw new ApiError(403, "Forbidden", "Acesso negado");
    });
    await expect(page()).rejects.toMatchObject({ digest: "NEXT_NOT_FOUND" });
  });

  it("sends a missing session to the login and lets a real failure through", async () => {
    await expect(adminPage(async () => Promise.reject(new ApiError(401, "Sessão expirada")))()).rejects.toThrow("REDIRECT /login");
    await expect(adminPage(async () => Promise.reject(new ApiError(500, "Boom")))()).rejects.toMatchObject({ status: 500 });
  });

  it("answers what the page answers for an admin", async () => {
    expect(await adminPage(async (n: number) => n + 1)(1)).toBe(2);
  });
});

describe("GET /api/admin/server", () => {
  it("answers the reading for an admin, with no cache", async () => {
    mocks.apiFetch.mockResolvedValueOnce({ version: "1.0.0" });
    const { GET } = await import("../src/app/api/admin/server/route");
    const response = await GET(new Request("http://localhost/api/admin/server"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ version: "1.0.0" });
  });

  it("answers 401 without a session, 403 for a normal user and 503 when the API is down", async () => {
    const { GET } = await import("../src/app/api/admin/server/route");
    mocks.authorize.mockResolvedValueOnce({ denied: Response.json({ error: "Não autenticado." }, { status: 401 }) });
    expect((await GET(new Request("http://localhost/api/admin/server"))).status).toBe(401);
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(403, "Forbidden", "Acesso negado"));
    expect((await GET(new Request("http://localhost/api/admin/server"))).status).toBe(403);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.apiFetch.mockRejectedValueOnce(new Error("fetch failed"));
    expect((await GET(new Request("http://localhost/api/admin/server"))).status).toBe(503);
    log.mockRestore();
  });
});
