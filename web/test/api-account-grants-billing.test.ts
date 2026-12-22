import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {} }));
vi.mock("../src/server/api-client", async (importActual) => ({ ...(await importActual<typeof import("../src/server/api-client")>()), apiFetch: mocks.apiFetch }));

import { ApiError } from "../src/server/api-client";
import { createGrant, listGrants, revokeGrant } from "../src/server/api/admin";
import { grantAccessAction, revokeGrantAction } from "../src/server/api/admin-actions";
import { changeMethodAction, changePlanAction, refreshBillingAction, subscribeAction } from "../src/server/api/billing-actions";
import { acceptTerms, readMe, requestDeletion, restoreAccount, saveName, toMe } from "../src/server/api/me";
import { saveGuideCardsAction, saveGuideCategoriesAction } from "../src/server/api/onboarding-actions";

const call = (n = 0) => mocks.apiFetch.mock.calls[n] as [string, { method?: string; json?: unknown }?];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

const payload = (over: Record<string, unknown> = {}): Parameters<typeof toMe>[0] => ({
  userId: "u1",
  email: "maria@example.com",
  name: "  Maria  ",
  account: { state: "ACTIVE" },
  terms: { acceptedVersion: "2026-12", currentVersion: "2026-12", acceptanceRequired: false },
  ...over,
});

describe("the signed-in person", () => {
  it("reads the name trimmed, the terms as accepted and the account state in lower case", () => {
    expect(toMe(payload())).toEqual({ userId: "u1", email: "maria@example.com", name: "Maria", termsAccepted: true, acceptedBefore: true, termsVersion: "2026-12", state: "active", deletionScheduledFor: null });
  });

  it("a blank name is no name, a new version is not a first sign-up and a scheduled deletion keeps its date", () => {
    const me = toMe(payload({ name: "   ", account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-29T15:00:00Z" }, terms: { acceptedVersion: "2026-06", currentVersion: "2026-12", acceptanceRequired: true } }));
    expect(me).toMatchObject({ name: null, termsAccepted: false, acceptedBefore: true, state: "deletion_scheduled", deletionScheduledFor: "2026-12-29T15:00:00Z" });
    expect(toMe(payload({ terms: { currentVersion: "2026-12", acceptanceRequired: true } })).acceptedBefore).toBe(false);
  });

  it("each change goes to its own route with the right verb", async () => {
    mocks.apiFetch.mockResolvedValue(payload());
    await readMe();
    await saveName("Ana");
    await acceptTerms("2026-12");
    await requestDeletion();
    await restoreAccount();
    expect(mocks.apiFetch.mock.calls.map(([path, init]) => `${init?.method ?? "GET"} ${path}`)).toEqual(["GET /me", "PATCH /me", "POST /me/terms", "DELETE /me", "POST /me/restore"]);
    expect(call(1)[1]?.json).toEqual({ name: "Ana" });
    expect(call(2)[1]?.json).toEqual({ version: "2026-12" });
  });
});

describe("free access grants", () => {
  it("lists, creates and withdraws through the admin routes, with the id kept safe in the path", async () => {
    mocks.apiFetch.mockResolvedValue([]);
    await listGrants();
    await createGrant({ email: "ana@example.com" });
    await revokeGrant("a/b c");
    expect(call(0)[0]).toBe("/admin/grants");
    expect(call(1)).toEqual(["/admin/grants", { method: "POST", json: { email: "ana@example.com" } }]);
    expect(call(2)[0]).toBe("/admin/grants/a%2Fb%20c");
    expect(call(2)[1]?.method).toBe("DELETE");
  });

  it("refuses a bad e-mail before calling the API and sends only the optional fields that were filled", async () => {
    expect(await grantAccessAction({ email: "sem-arroba", note: "", endsOn: "" })).toEqual({ ok: false, error: "Informe um e-mail válido." });
    expect(mocks.apiFetch).not.toHaveBeenCalled();

    mocks.apiFetch.mockResolvedValue({ id: "g1" });
    await grantAccessAction({ email: "  ana@example.com ", note: "  Irmã ", endsOn: "" });
    expect(call(0)[1]?.json).toEqual({ email: "ana@example.com", note: "Irmã" });
    await grantAccessAction({ email: "ana@example.com", note: " ", endsOn: "2027-03-31" });
    expect(call(1)[1]?.json).toEqual({ email: "ana@example.com", endsOn: "2027-03-31" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("shows the API's reason when it refuses, and a calm message when it is down", async () => {
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(403, "Forbidden", "Só o dono pode liberar acessos."));
    expect(await grantAccessAction({ email: "ana@example.com", note: "", endsOn: "" })).toEqual({ ok: false, error: "Só o dono pode liberar acessos." });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.apiFetch.mockRejectedValueOnce(new ApiError(503, "Unavailable", "x"));
    expect(await revokeGrantAction("g1")).toEqual({ ok: false, error: "Não foi possível retirar o acesso agora. Tente de novo." });
  });

  it("withdrawing answers ok with nothing to show", async () => {
    mocks.apiFetch.mockResolvedValue(null);
    expect(await revokeGrantAction("g1")).toEqual({ ok: true, data: null });
  });
});

const overview = { enabled: true, status: "ACTIVE", access: "FULL", plan: "YEARLY", plans: [] };
const holder = { name: "Maria", cpf: "529.982.247-25" };

describe("billing actions", () => {
  it("changes the plan only to a plan that exists", async () => {
    expect(await changePlanAction("weekly" as never)).toEqual({ ok: false, error: "Escolha um plano." });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
    mocks.apiFetch.mockResolvedValue(overview);
    const r = await changePlanAction("yearly");
    expect(r.ok && r.data?.plan).toBe("yearly");
    expect(call(0)).toEqual(["/billing/plan", { method: "POST", json: { plan: "YEARLY" } }]);
  });

  it("asks again for the payment without refreshing the pages", async () => {
    mocks.apiFetch.mockResolvedValue(overview);
    const r = await refreshBillingAction();
    expect(r.ok && r.data?.status).toBe("active");
    expect(call(0)[0]).toBe("/billing");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("an API that is down reads as a payments-unavailable message, not a stack trace", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.apiFetch.mockRejectedValue(new Error("boom"));
    expect(await refreshBillingAction()).toEqual({ ok: false, error: "Pagamentos indisponíveis no momento. Tente de novo em instantes." });
  });

  it("cleans the CPF and the card digits before sending, and sends the card only when there is one", async () => {
    mocks.apiFetch.mockResolvedValue(overview);
    await changeMethodAction({ method: "credit_card", holder, card: { holderName: "MARIA", number: "4111 1111 1111 1111", expiryMonth: "12", expiryYear: "2030", cvv: "12 3" } });
    const sent = call(0)[1]?.json as { method: string; holder: { cpf: string }; card: { number: string; cvv: string } };
    expect(call(0)[0]).toBe("/billing/payment-method");
    expect(sent.method).toBe("CREDIT_CARD");
    expect(sent.holder.cpf).toBe("52998224725");
    expect(sent.card.number).toBe("4111111111111111");
    expect(sent.card.cvv).toBe("123");

    await changeMethodAction({ method: "pix", holder });
    expect(call(1)[1]?.json).not.toHaveProperty("card");
  });

  it("subscribing to an unknown plan is refused before any call", async () => {
    expect(await subscribeAction("daily" as never, { method: "pix", holder })).toEqual({ ok: false, error: "Escolha um plano para assinar." });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("a card the bank refused shows the API's message in Portuguese", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError(422, "card_refused", "Cartão recusado. Confira os dados ou use outro."));
    expect(await subscribeAction("monthly", { method: "credit_card", holder })).toEqual({ ok: false, error: "Cartão recusado. Confira os dados ou use outro." });
  });
});

describe("first-use guide saves", () => {
  it("saving cards and categories answers one result per item and marks the guide as started", async () => {
    mocks.apiFetch.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === "/preferences/onboarding" && !init?.method) return { status: "PENDING" };
      return { id: "new-id" };
    });
    const cards = await saveGuideCardsAction([{ key: "k1", id: null, input: { name: "Roxinho" } as never }]);
    expect(cards).toEqual({ ok: true, data: [{ key: "k1", id: "new-id" }] });
    const categories = await saveGuideCategoriesAction([{ key: "k2", id: null, input: { name: "Mercado", kind: "expense" } as never }]);
    expect(categories).toEqual({ ok: true, data: [{ key: "k2", id: "new-id" }] });
    const paths = mocks.apiFetch.mock.calls.map(([path, init]) => `${init?.method ?? "GET"} ${path}`);
    expect(paths).toContain("PUT /preferences/onboarding");
  });
});
