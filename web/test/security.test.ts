import { safeCallbackUrl } from "../src/server/auth-mode";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_MIGRATIONS } from "@/server/control/schema";
import { memoryRateLimiter } from "@/server/rate-limit";
import { migrate, openClient, sql } from "@/server/sql";

vi.mock("@/auth", () => ({ auth: async () => null }));
const { contentSecurityPolicy } = await import("@/proxy");

describe("migrations", () => {
  it("apply each migration with its version, or nothing of it", async () => {
    const db = openClient(":memory:");
    const steps = ["CREATE TABLE a (x INTEGER);", "CREATE TABLE b (x INTEGER); INSERT INTO a VALUES (1); INSERT INTO missing VALUES (1);"];
    await expect(migrate(db, steps)).rejects.toThrow();
    const q = sql(db);
    expect((await q.get<{ version: number }>("SELECT version FROM schema_version"))!.version).toBe(1);
    expect(await q.get("SELECT 1 FROM sqlite_master WHERE name = 'b'")).toBeUndefined();
    expect(await q.all("SELECT * FROM a")).toEqual([]);
    // Fixed, it goes on from where it stopped.
    await migrate(db, [steps[0], "CREATE TABLE b (x INTEGER);"]);
    expect((await q.get<{ version: number }>("SELECT version FROM schema_version"))!.version).toBe(2);
  });

  it("create the control tables the billing relies on", async () => {
    const db = openClient(":memory:");
    await migrate(db, CONTROL_MIGRATIONS);
    const columns = async (table: string) => (await sql(db).all<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name);
    expect(await columns("users")).toEqual(["id", "email", "name", "image", "created_at", "last_seen_at", "status", "db_ref", "terms_accepted_at", "terms_version"]);
    expect(await columns("subscriptions")).toEqual(["user_id", "status", "plan", "trial_ends_at", "current_period_end", "asaas_customer_id", "asaas_subscription_id", "updated_at"]);
    expect(await columns("billing_events")).toEqual(["id", "type", "payload", "received_at"]);
    await expect(db.execute("INSERT INTO subscriptions (user_id, status, updated_at) VALUES ('x', 'free', 'now')")).rejects.toThrow();
  });

  it("keep foreign keys on after a transaction", async () => {
    const db = openClient(":memory:");
    await migrate(db, CONTROL_MIGRATIONS);
    await db.transaction("write").then((t) => t.commit());
    expect((await db.execute("PRAGMA foreign_keys")).rows[0][0]).toBe(1);
  });
});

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
