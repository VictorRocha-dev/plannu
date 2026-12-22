import { beforeEach, describe, expect, it, vi } from "vitest";
import { findInstitution } from "@/config/institutions";
import type { DB, Q } from "@/server/sql";
import { createDb, migrate, sql } from "@/server/sql";

// The actions run for real on an in-memory database. Faked: Next's request scope, and the transaction wrapper, because libSQL
// moves to a new (empty) connection after a transaction on ":memory:".
const context = vi.hoisted(() => ({ db: null as unknown, revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: context.revalidatePath }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/server/db", () => ({ getDb: async () => context.db, getQ: async () => sql(context.db as DB) }));
vi.mock("@/server/sql", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/sql")>();
  return { ...original, tx: <T>(db: DB, fn: (q: Q) => Promise<T>) => fn(original.sql(db)) };
});

const { saveAccountAction, saveCardAction } = await import("@/server/actions");
const { getAccount, getCard, listAccounts, listCards } = await import("@/server/repo");

let q: Q;

beforeEach(async () => {
  vi.stubEnv("AUTH_DISABLED", "true");
  vi.stubEnv("VERCEL", "");
  context.revalidatePath.mockClear();
  const db = createDb(":memory:");
  await migrate(db);
  context.db = db;
  q = sql(db);
});

const NUBANK_PJ = findInstitution("nubank.pj")!;
const card = { name: "Nubank PJ", limit_cents: 1630000, closing_day: 5, due_day: 12, payment_account_id: null };

describe("icon of an account or card", () => {
  it("changes an account to Nubank PJ, reads it back and refreshes every screen", async () => {
    const created = await saveAccountAction({ name: "Nubank PJ", institution: "nubank", color: null, kind: "savings", include_in_total: false });
    const id = created.ok ? created.data : 0;
    context.revalidatePath.mockClear();

    expect(await saveAccountAction({ name: "Nubank PJ", institution: NUBANK_PJ.id, color: null, kind: "savings", include_in_total: false }, id)).toEqual({ ok: true, data: id });
    expect(await getAccount(id)).toMatchObject({ institution: "nubank.pj", color: null, name: "Nubank PJ", kind: "savings", include_in_total: 0 });
    expect(await listAccounts()).toMatchObject([{ id, institution: "nubank.pj" }]);
    expect(context.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("changes an account between a bank logo and a custom icon with its color", async () => {
    const created = await saveAccountAction({ name: "Reserve", institution: "itau.empresas", color: null });
    const id = created.ok ? created.data : 0;
    await saveAccountAction({ name: "Reserve", institution: "cofrinho", color: "f06424" }, id);
    expect(await getAccount(id)).toMatchObject({ institution: "cofrinho", color: "f06424" });
    await saveAccountAction({ name: "Reserve", institution: "itau.empresas", color: null }, id);
    expect(await getAccount(id)).toMatchObject({ institution: "itau.empresas", color: null });
  });

  it("changes a card the same way", async () => {
    const created = await saveCardAction({ ...card, institution: "nubank", color: null });
    const id = created.ok ? created.data : 0;
    context.revalidatePath.mockClear();

    expect(await saveCardAction({ ...card, institution: NUBANK_PJ.id, color: null }, id)).toEqual({ ok: true, data: id });
    expect(await getCard(id)).toMatchObject({ institution: "nubank.pj", color: null, limit_cents: 1630000, closing_day: 5, due_day: 12 });
    expect(context.revalidatePath).toHaveBeenCalledWith("/", "layout");

    await saveCardAction({ ...card, institution: "card", color: "a3c8ce" }, id);
    expect(await listCards()).toMatchObject([{ id, institution: "card", color: "a3c8ce" }]);
  });

  it("creates an account and a card with the picked icon", async () => {
    await saveAccountAction({ name: "Wallet", institution: "carteira", color: "101e4c", initial_balance_cents: -1500 });
    await saveCardAction({ ...card, institution: NUBANK_PJ.id, color: null });
    expect(await q.get("SELECT institution, color FROM accounts")).toEqual({ institution: "carteira", color: "101e4c" });
    expect((await listAccounts())[0].balance_cents).toBe(-1500);
    expect(await q.get("SELECT institution, color FROM cards")).toEqual({ institution: "nubank.pj", color: null });
  });
});
