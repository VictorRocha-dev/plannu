import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as { user: { id: string; email: string } } | null }));
vi.mock("@/auth", () => ({ auth: async () => mocks.session, unstable_update: async () => null, signOut: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { getControl } = await import("@/server/control/db");
const { closeDatabase, databaseFor, getQ } = await import("@/server/db");
const { requireUser, UnauthorizedError, forgetAccount } = await import("@/server/session");
const { acceptTerms, adoptOwner, deleteAccount, findUserById, OwnerProtectedError, provisionUser, TRIAL_DAYS } = await import("@/server/tenancy/accounts");
const { localPlatform } = await import("@/server/tenancy/platform");
const { authBypassed } = await import("@/server/auth-mode");
const { createTransactionAction, deleteTransactionAction, saveAccountAction, deleteAccountAction, createInvestmentAccountAction, createInvestmentAction, deleteInvestmentAction } = await import("@/server/actions");
const { transactionDetailsAction } = await import("@/server/transactions-actions");
const { listAttachmentsAction, deleteAttachmentsAction } = await import("@/server/attachments-actions");
const { GET: downloadAttachment } = await import("@/app/api/attachments/[id]/route");
const { GET: exportCsv } = await import("@/app/api/export/route");
const { GET: exportZip } = await import("@/app/api/conta/exportar/route");
const { addAttachment } = await import("@/server/attachments");
const { listAccounts } = await import("@/server/repo");
const { quotesOf } = await import("@/server/market/store");
const { deleteUserAccount } = await import("@/server/tenancy/service");
const { createDb, migrate, sql } = await import("@/server/sql");

type Id = string;
let dir: string;
let platform: ReturnType<typeof localPlatform>;
let a: Id;
let b: Id;

const as = (id: Id | null, email = "x@example.com") => {
  mocks.session = id ? { user: { id, email } } : null;
};

async function signUp(email: string): Promise<Id> {
  const control = await getControl();
  const user = await provisionUser(control, platform, { email, name: email.split("@")[0] });
  await acceptTerms(control, user.id, { name: user.name ?? "x", version: "test" });
  forgetAccount(user.id);
  return user.id;
}

/** Every row of every table of a database file, in order. */
function dump(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
    return Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()]));
  } finally {
    db.close();
  }
}

/** Names and contents of a ZIP (stored or deflated entries). */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    const body = bytes.subarray(start, start + size);
    out.set(name, method === 8 ? new Uint8Array(inflateRawSync(body)) : body);
    at += 46 + nameLength;
  }
  return out;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "plannu-tenancy-"));
  platform = localPlatform(dir.replace(/\\/g, "/"));
  vi.stubEnv("AUTH_DISABLED", "");
  vi.stubEnv("VERCEL", "");
  a = await signUp("ana@example.com");
  b = await signUp("bia@example.com");
});

afterAll(async () => {
  const control = await getControl();
  for (const id of [a, b]) {
    const user = await findUserById(control, id);
    if (user) closeDatabase(user.db_ref);
  }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows may still hold a closed file for a moment; the folder is in the temp directory.
  }
});

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("AUTH_DISABLED", "");
  as(null);
});

describe("one database per user", () => {
  it("gives each user a database file of their own", async () => {
    const control = await getControl();
    const [ua, ub] = [await findUserById(control, a), await findUserById(control, b)];
    expect(ua!.db_ref).not.toBe(ub!.db_ref);
    expect(existsSync(ua!.db_ref)).toBe(true);
    expect(existsSync(ub!.db_ref)).toBe(true);
  });

  it("never lets B reach A's data by id", async () => {
    as(a, "ana@example.com");
    const account = await saveAccountAction({ name: "Conta da Ana" });
    expect(account.ok).toBe(true);
    const accountId = (account as { data: number }).data;
    const created = await createTransactionAction({ kind: "expense", description: "Mercado da Ana", amount_cents: 1234, date: "2026-12-10", paid: true, origin: { type: "account", id: accountId }, category_id: null });
    expect(created.ok).toBe(true);
    const [txId] = (created as { data: number[] }).data;
    const attachment = await addAttachment(await getQ(), { transaction_id: txId, name: "nota.pdf", content: new TextEncoder().encode("%PDF-1.7 1234") });
    const invAccount = await createInvestmentAccountAction({ name: "Corretora da Ana", institution: null, color: null });
    const invAccountId = (invAccount as { data: number }).data;
    const investment = await createInvestmentAction(
      { account_id: invAccountId, class: "fixed", name: "CDB da Ana", symbol: null, product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } },
      { kind: "buy", date: "2026-12-01", quantity: null, amount_cents: 100000, side: { type: "here" } },
    );
    expect(investment.ok).toBe(true);
    const investmentId = (investment as { data: number }).data;

    as(b, "bia@example.com");
    expect(await listAccounts({ includeArchived: true })).toEqual([]);
    expect(await transactionDetailsAction(txId)).toEqual({ ok: true, data: null });
    expect((await deleteTransactionAction(txId, "one")).ok).toBe(false);
    await deleteAccountAction(accountId);
    await deleteInvestmentAction(investmentId);
    expect(await listAttachmentsAction(txId)).toEqual({ ok: true, data: [] });
    await deleteAttachmentsAction(txId, [attachment.id]);
    expect((await downloadAttachment(new Request("http://localhost/api/attachments/1"), { params: Promise.resolve({ id: String(attachment.id) }) })).status).toBe(404);
    const csv = await (await exportCsv(new Request("http://localhost/api/export"))).text();
    expect(csv).not.toContain("Mercado da Ana");
    const zip = unzip(new Uint8Array(await (await exportZip(new Request("http://localhost/api/conta/exportar"))).arrayBuffer()));
    expect(JSON.parse(new TextDecoder().decode(zip.get("dados/transactions.json")!))).toEqual([]);
    expect([...zip.keys()].some((name) => name.startsWith("anexos/"))).toBe(false);

    // A's data is all still there.
    as(a, "ana@example.com");
    const q = await getQ();
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM transactions WHERE description = 'Mercado da Ana'"))!.n).toBe(1);
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM investments"))!.n).toBe(1);
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM attachments"))!.n).toBe(1);
    expect((await q.get<{ n: number }>("SELECT count(*) AS n FROM accounts WHERE name = 'Conta da Ana'"))!.n).toBe(1);
    const own = unzip(new Uint8Array(await (await exportZip(new Request("http://localhost/api/conta/exportar"))).arrayBuffer()));
    expect(JSON.parse(new TextDecoder().decode(own.get("dados/transactions.json")!))).toHaveLength(1);
    expect([...own.keys()].filter((name) => name.startsWith("anexos/"))).toHaveLength(1);
    expect(new TextDecoder().decode(own.get("dados/accounts.json")!)).toContain("Conta da Ana");
  });

  it("shares market data between users", async () => {
    const control = await getControl();
    const [ua, ub] = [await findUserById(control, a), await findUserById(control, b)];
    const qa = sql(await databaseFor(ua!.db_ref, null));
    const qb = sql(await databaseFor(ub!.db_ref, null));
    const quote = { price: 38.5, previous: 38, at: "2026-12-15T15:00:00.000Z" };
    const provider = { quote: vi.fn(async () => quote) } as unknown as Parameters<typeof quotesOf>[1];
    await quotesOf(qa, provider, [{ class: "stock", symbol: "PETR4" }], true);
    const seen = await quotesOf(qb, provider, [{ class: "stock", symbol: "PETR4" }], false);
    expect(seen.get("quote:b3:PETR4")?.data).toEqual(quote);
    expect(provider.quote).toHaveBeenCalledTimes(1);
    expect(await qb.all("SELECT * FROM market_cache")).toEqual([]);
  });
});

describe("provisioning", () => {
  it("is idempotent and starts a 7-day trial", async () => {
    const control = await getControl();
    const now = new Date("2026-12-15T12:00:00.000Z");
    const first = await provisionUser(control, platform, { email: "Caio@Example.com", name: "Caio" }, { now });
    const again = await provisionUser(control, platform, { email: "caio@example.com" }, { now: new Date("2026-12-20T00:00:00.000Z") });
    expect(again.id).toBe(first.id);
    expect(first.email).toBe("caio@example.com");
    const subs = await sql(control).all<{ status: string; trial_ends_at: string }>("SELECT status, trial_ends_at FROM subscriptions WHERE user_id = ?", [first.id]);
    expect(subs).toEqual([{ status: "trialing", trial_ends_at: new Date(now.getTime() + TRIAL_DAYS * 86_400_000).toISOString() }]);
    const db = createDb(first.db_ref);
    expect((await db.execute("SELECT count(*) AS n FROM categories WHERE system_key IS NOT NULL")).rows[0].n).toBe(4);
    db.close();
  });
});

describe("the owner", () => {
  it("adopts the current database without changing a row", async () => {
    // A database with data, as the app had it before accounts.
    const original = join(dir, "plannu-original.db");
    const seed = createDb(original);
    await migrate(seed);
    await seed.execute("INSERT INTO accounts (name) VALUES ('Itaú')");
    await seed.execute("INSERT INTO transactions (type, description, amount_cents, date, purchase_date, account_id) VALUES ('expense', 'Padaria', -1500, '2026-12-01', '2026-12-01', 1)");
    seed.close();
    const copy = join(dir, "plannu-copy.db");
    copyFileSync(original, copy);
    const before = dump(copy);

    const control = await getControl();
    const first = await adoptOwner(control, { email: "dono@example.com", ref: copy });
    const again = await adoptOwner(control, { email: "DONO@example.com", ref: copy });
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.user.id).toBe(first.user.id);
    expect((await sql(control).get<{ status: string }>("SELECT status FROM subscriptions WHERE user_id = ?", [first.user.id]))!.status).toBe("comp");
    await expect(adoptOwner(control, { email: "dono@example.com", ref: join(dir, "other.db") })).rejects.toThrow();

    // Opened by the app as his database: still the same rows.
    const db = await databaseFor(copy, null);
    await sql(db).all("SELECT * FROM transactions");
    closeDatabase(copy);
    expect(dump(copy)).toEqual(before);
  });

  it("is who the app acts as with the login off", async () => {
    const control = await getControl();
    const { user } = await adoptOwner(control, { email: "dono@example.com", ref: join(dir, "plannu-copy.db") });
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("OWNER_EMAIL", "dono@example.com");
    expect(await requireUser()).toEqual({ userId: user.id, email: "dono@example.com" });
  });

  it("cannot have the account deleted", async () => {
    const control = await getControl();
    const { user } = await adoptOwner(control, { email: "dono@example.com", ref: join(dir, "plannu-copy.db") });
    vi.stubEnv("OWNER_EMAIL", "dono@example.com");
    await expect(deleteAccount(control, platform, user.id)).rejects.toBeInstanceOf(OwnerProtectedError);
    await expect(deleteUserAccount(user.id)).rejects.toBeInstanceOf(OwnerProtectedError);
    expect((await findUserById(control, user.id))!.status).toBe("active");
    expect(existsSync(join(dir, "plannu-copy.db"))).toBe(true);
  });
});

describe("sessions", () => {
  it("requires a session", async () => {
    as(null);
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
    as("someone-unknown");
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("asks for the terms before any data", async () => {
    const control = await getControl();
    const user = await provisionUser(control, platform, { email: "novo@example.com" });
    as(user.id, user.email);
    await expect(requireUser()).rejects.toMatchObject({ reason: "terms" });
    expect(await requireUser({ pendingTerms: true })).toEqual({ userId: user.id, email: "novo@example.com" });
    expect((await saveAccountAction({ name: "x" })).ok).toBe(false);
  });

  it("never skips the login in production", () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(authBypassed()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(authBypassed()).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(authBypassed()).toBe(false);
  });
});

describe("account deletion", () => {
  it("removes the database and its backups, and marks the user deleted", async () => {
    const id = await signUp("sai@example.com");
    const control = await getControl();
    const user = (await findUserById(control, id))!;
    as(id, "sai@example.com");
    await saveAccountAction({ name: "Conta" });
    await deleteUserAccount(id);
    // Gone, or (Windows keeps files libSQL opened locked) left without a single table.
    if (existsSync(user.db_ref)) expect(Object.keys(dump(user.db_ref))).toEqual([]);
    const backups = join(dir, "backups");
    expect(existsSync(backups) && readdirSync(backups).some((f) => f.startsWith(id))).toBe(false);
    const after = (await findUserById(control, id))!;
    expect(after).toMatchObject({ status: "deleted", name: null, image: null });
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
    // Signing up again gets a new, empty database and must accept the terms again.
    const back = await provisionUser(control, platform, { email: "sai@example.com" });
    expect(back).toMatchObject({ id, status: "active", terms_accepted_at: null });
  });
});
