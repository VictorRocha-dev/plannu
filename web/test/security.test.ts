import { inflateRawSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_MIGRATIONS } from "@/server/control/schema";
import { memoryRateLimiter } from "@/server/rate-limit";
import { createDb, migrate, MIGRATIONS, pendingMigrations, sql } from "@/server/sql";
import { tursoPlatform } from "@/server/tenancy/platform";
import * as v from "@/server/validation";
import { zipBytes } from "@/server/zip";

vi.mock("@/auth", () => ({ auth: async () => null }));
const { contentSecurityPolicy } = await import("@/proxy");

describe("migrations", () => {
  it("apply each migration with its version, or nothing of it", async () => {
    const db = createDb(":memory:");
    const steps = ["CREATE TABLE a (x INTEGER);", "CREATE TABLE b (x INTEGER); INSERT INTO a VALUES (1); INSERT INTO missing VALUES (1);"];
    await expect(migrate(db, steps)).rejects.toThrow();
    const q = sql(db);
    expect((await q.get<{ version: number }>("SELECT version FROM schema_version"))!.version).toBe(1);
    expect(await q.get("SELECT 1 FROM sqlite_master WHERE name = 'b'")).toBeUndefined();
    expect(await q.all("SELECT * FROM a")).toEqual([]);
    // Fixed, it goes on from where it stopped.
    await migrate(db, [steps[0], "CREATE TABLE b (x INTEGER);"]);
    expect(await pendingMigrations(db, ["", ""])).toBe(0);
  });

  it("create the control tables the billing relies on", async () => {
    const db = createDb(":memory:");
    await migrate(db, CONTROL_MIGRATIONS);
    const columns = async (table: string) => (await sql(db).all<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name);
    expect(await columns("users")).toEqual(["id", "email", "name", "image", "created_at", "last_seen_at", "status", "db_ref", "terms_accepted_at", "terms_version"]);
    expect(await columns("subscriptions")).toEqual(["user_id", "status", "plan", "trial_ends_at", "current_period_end", "asaas_customer_id", "asaas_subscription_id", "updated_at"]);
    expect(await columns("billing_events")).toEqual(["id", "type", "payload", "received_at"]);
    await expect(db.execute("INSERT INTO subscriptions (user_id, status, updated_at) VALUES ('x', 'free', 'now')")).rejects.toThrow();
  });

  it("keep foreign keys on after a transaction", async () => {
    const db = createDb(":memory:");
    await migrate(db, MIGRATIONS);
    await db.transaction("write").then((t) => t.commit());
    expect((await db.execute("PRAGMA foreign_keys")).rows[0][0]).toBe(1);
  });
});

describe("input of the server actions", () => {
  const good = { kind: "expense", description: "Mercado", amount_cents: 1000, date: "2026-12-10", paid: true, origin: { type: "account", id: 1 }, category_id: null };

  it("accepts what the forms send", () => {
    expect(v.check(v.transactionInput, good)).toEqual(good);
    expect(v.check(v.transactionInput, { ...good, repeat: { mode: "installment", count: 3, periodicity: "monthly", value: "total" }, tag_ids: [1], new_tags: ["viagem"] })).toMatchObject({ repeat: { count: 3 } });
  });

  it("refuses wrong types, sizes and counts", () => {
    for (const bad of [
      { ...good, amount_cents: "1000" },
      { ...good, amount_cents: 1.5 },
      { ...good, description: "x".repeat(501) },
      { ...good, date: "10/12/2026" },
      { ...good, origin: { type: "bank", id: 1 } },
      { ...good, origin: { type: "account", id: -1 } },
      { ...good, new_tags: Array(51).fill("t") },
      { ...good, repeat: { mode: "installment", count: 5000, periodicity: "monthly" } },
      null,
    ]) {
      expect(() => v.check(v.transactionInput, bad)).toThrow("Dados inválidos");
    }
    expect(() => v.check(v.ids, Array(5001).fill(1))).toThrow();
    expect(() => v.check(v.id, "1; DROP TABLE x")).toThrow();
    expect(() => v.check(v.personName, "   ")).toThrow();
    expect(v.check(v.personName, "  Ana   Maria ")).toBe("Ana Maria");
    expect(v.email.safeParse(" Ana@Example.COM ").data).toBe("ana@example.com");
    expect(v.email.safeParse("not an e-mail").success).toBe(false);
  });

  it("reads the import target of a form", () => {
    expect(v.importTarget.parse("a12")).toEqual({ type: "account", id: 12 });
    expect(v.importTarget.parse({ type: "card", id: 3 })).toEqual({ type: "card", id: 3 });
    expect(v.importTarget.safeParse("x1").success).toBe(false);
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
});

describe("zip", () => {
  it("writes entries a reader can open", async () => {
    const text = new TextEncoder().encode(JSON.stringify({ a: "çã".repeat(100) }));
    const raw = new Uint8Array([1, 2, 3, 4]);
    const zip = await zipBytes([
      { name: "dados/a.json", data: text, compress: true },
      { name: "anexos/1/nota.pdf", data: raw },
    ]);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    // First entry: deflated JSON.
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const nameLength = view.getUint16(26, true);
    const size = view.getUint32(18, true);
    expect(new TextDecoder().decode(zip.subarray(30, 30 + nameLength))).toBe("dados/a.json");
    expect(new Uint8Array(inflateRawSync(zip.subarray(30 + nameLength, 30 + nameLength + size)))).toEqual(text);
  });
});

describe("Turso platform", () => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("creates a database in the group with a token of its own", async () => {
    const calls: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(url)} ${init?.body ?? ""}`);
      if (String(url).endsWith("/databases")) return reply(200, { database: { Name: "u-1", Hostname: "u-1-acme.aws-us-east-1.turso.io" } });
      return reply(200, { jwt: "token-1" });
    }) as unknown as typeof globalThis.fetch;
    const platform = tursoPlatform({ apiToken: "secret", org: "acme", group: "default", fetch });
    const id = "0b5c8a0e-1111-4222-8333-444455556666";
    expect(await platform.create(id)).toEqual({ ref: "libsql://u-1-acme.aws-us-east-1.turso.io", authToken: "token-1" });
    expect(calls[0]).toBe(`POST https://api.turso.tech/v1/organizations/acme/databases {"name":"u-${id}","group":"default"}`);
    expect(calls[1]).toContain(`/databases/u-${id}/auth/tokens?authorization=full-access`);
  });

  it("reuses a database that already exists", async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST" && String(url).endsWith("/databases")) return reply(409, { error: "exists" });
      if (init?.method === "GET") return reply(200, { database: { Hostname: "u-x-acme.turso.io" } });
      return reply(200, { jwt: "t" });
    }) as unknown as typeof globalThis.fetch;
    expect(await tursoPlatform({ apiToken: "s", org: "acme", group: "g", fetch }).create("0b5c8a0e-1111-4222-8333-444455556666")).toMatchObject({ ref: "libsql://u-x-acme.turso.io" });
  });

  it("destroys only the database made for that user", async () => {
    const fetch = vi.fn(async () => reply(200, {})) as unknown as typeof globalThis.fetch;
    const platform = tursoPlatform({ apiToken: "s", org: "acme", group: "g", fetch });
    const id = "0b5c8a0e-1111-4222-8333-444455556666";
    await expect(platform.destroy(id, "libsql://plannu-acme.turso.io")).rejects.toThrow();
    await platform.destroy(id, `libsql://u-${id}-acme.turso.io`);
    expect(fetch).toHaveBeenCalledTimes(1);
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
