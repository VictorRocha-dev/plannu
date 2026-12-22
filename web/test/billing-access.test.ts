import { describe, expect, it } from "vitest";
import { abandonedTrials, accessOf, SUBSCRIPTION_REQUIRED_MESSAGE, SubscriptionRequired, subscriptionErrorMessage } from "@/server/billing/access";
import { createBillingStore } from "@/server/billing/store";
import { addUser, controlDb } from "./billing-fixtures";

type Row = Parameters<typeof accessOf>[0];
const at = (iso: string) => new Date(iso);
const row = (over: Partial<NonNullable<Row>>): NonNullable<Row> => ({ status: "trialing", trial_ends_at: null, current_period_end: null, ...over });

describe("accessOf", () => {
  it("trialing: full until trial_ends_at, then read-only", () => {
    const trial = row({ status: "trialing", trial_ends_at: "2026-12-22T15:00:00.000Z" });
    expect(accessOf(trial, at("2026-12-15T12:00:00Z"))).toBe("full");
    expect(accessOf(trial, at("2026-12-22T14:59:59Z"))).toBe("full");
    expect(accessOf(trial, at("2026-12-22T15:00:01Z"))).toBe("read_only");
    expect(accessOf(row({ status: "trialing", trial_ends_at: null }), at("2026-12-15T12:00:00Z"))).toBe("read_only");
  });

  it("reads a plain date as the whole day in Brasília, and SQLite's datetime as UTC", () => {
    const trial = row({ status: "trialing", trial_ends_at: "2026-12-22" });
    expect(accessOf(trial, at("2026-12-23T02:59:00Z"))).toBe("full"); // 23:59 in Brasília
    expect(accessOf(trial, at("2026-12-23T03:00:01Z"))).toBe("read_only");
    const sqlite = row({ status: "trialing", trial_ends_at: "2026-12-22 15:00:00" });
    expect(accessOf(sqlite, at("2026-12-22T14:00:00Z"))).toBe("full");
    expect(accessOf(sqlite, at("2026-12-22T16:00:00Z"))).toBe("read_only");
  });

  it("active and comp: always full", () => {
    for (const status of ["active", "comp"] as const) {
      expect(accessOf(row({ status, current_period_end: "2020-01-01" }), at("2030-01-01T00:00:00Z"))).toBe("full");
      expect(accessOf(row({ status }), at("2030-01-01T00:00:00Z"))).toBe("full");
    }
  });

  it("past_due: full for 3 days after the unpaid due date, then read-only", () => {
    const due = row({ status: "past_due", current_period_end: "2027-01-15" });
    expect(accessOf(due, at("2027-01-16T12:00:00Z"))).toBe("full");
    expect(accessOf(due, at("2027-01-19T02:59:00Z"))).toBe("full"); // 18/01 23:59 in Brasília
    expect(accessOf(due, at("2027-01-19T03:00:01Z"))).toBe("read_only");
  });

  it("past_due without a paid period counts the grace from the trial end", () => {
    const due = row({ status: "past_due", trial_ends_at: "2026-12-22T15:00:00.000Z" });
    expect(accessOf(due, at("2026-12-25T14:00:00Z"))).toBe("full");
    expect(accessOf(due, at("2026-12-25T16:00:00Z"))).toBe("read_only");
    expect(accessOf(row({ status: "past_due" }), at("2026-12-25T16:00:00Z"))).toBe("read_only");
  });

  it("canceled: full until the paid period ends", () => {
    const canceled = row({ status: "canceled", current_period_end: "2027-01-15" });
    expect(accessOf(canceled, at("2027-01-15T20:00:00Z"))).toBe("full");
    expect(accessOf(canceled, at("2027-01-16T03:00:01Z"))).toBe("read_only");
  });

  it("canceled during the trial keeps the trial; without either date it is read-only", () => {
    const canceled = row({ status: "canceled", trial_ends_at: "2026-12-22T15:00:00.000Z", current_period_end: "2026-12-16" });
    expect(accessOf(canceled, at("2026-12-20T12:00:00Z"))).toBe("full");
    expect(accessOf(canceled, at("2026-12-23T12:00:00Z"))).toBe("read_only");
    expect(accessOf(row({ status: "canceled" }), at("2026-12-15T12:00:00Z"))).toBe("read_only");
  });

  it("expired, unknown or missing: read-only", () => {
    expect(accessOf(row({ status: "expired", current_period_end: "2030-01-01", trial_ends_at: "2030-01-01" }), at("2026-12-15T12:00:00Z"))).toBe("read_only");
    expect(accessOf(row({ status: "weird" as never }), at("2026-12-15T12:00:00Z"))).toBe("read_only");
    expect(accessOf(null, at("2026-12-15T12:00:00Z"))).toBe("read_only");
    expect(accessOf(row({ status: "trialing", trial_ends_at: "não é data" }), at("2026-12-15T12:00:00Z"))).toBe("read_only");
  });
});

describe("SubscriptionRequired", () => {
  it("carries the pt-BR message for the actions", () => {
    const err = new SubscriptionRequired();
    expect(err.message).toBe("Sua assinatura venceu. Assine para continuar editando.");
    expect(SUBSCRIPTION_REQUIRED_MESSAGE).toBe(err.message);
    expect(subscriptionErrorMessage(err)).toBe(err.message);
    expect(subscriptionErrorMessage(new Error("x"))).toBeNull();
  });
});

describe("abandonedTrials", () => {
  it("lists only trials ended more than 30 days ago that never paid", async () => {
    const q = await controlDb();
    await addUser(q, "old", { status: "trialing", trial_ends_at: "2026-11-01T10:00:00.000Z" });
    await addUser(q, "old-expired", { status: "expired", trial_ends_at: "2026-10-01" });
    await addUser(q, "old-canceled", { status: "canceled", trial_ends_at: "2026-10-01T10:00:00.000Z", asaas_subscription_id: "sub_x" });
    await addUser(q, "recent", { status: "trialing", trial_ends_at: "2026-11-20T10:00:00.000Z" });
    await addUser(q, "paid-then-canceled", { status: "canceled", trial_ends_at: "2026-10-01T10:00:00.000Z", current_period_end: "2026-11-01" });
    await addUser(q, "active", { status: "active", trial_ends_at: "2026-10-01T10:00:00.000Z", current_period_end: "2027-01-01" });
    await addUser(q, "comp", { status: "comp", trial_ends_at: "2026-10-01T10:00:00.000Z" });
    await addUser(q, "past-due", { status: "past_due", trial_ends_at: "2026-10-01T10:00:00.000Z" });

    const list = await abandonedTrials(createBillingStore(q), at("2026-12-15T12:00:00Z"));
    expect(list.map((r) => r.user_id).sort()).toEqual(["old", "old-canceled", "old-expired", "past-due"]);
    expect(list.find((r) => r.user_id === "old")?.email).toBe("old@example.com");
    // Listing changes nothing.
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM subscriptions"))?.n).toBe(8);
  });
});
