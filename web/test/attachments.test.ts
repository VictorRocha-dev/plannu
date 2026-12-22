import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, attachmentName, attachmentType, formatFileSize } from "@/domain/attachments";
import type { Transaction } from "@/domain/types";
import { addAttachment, attachmentFile, deleteAttachments, listAttachments, withAttachmentCounts } from "@/server/attachments";
import { bulkTransactions, createTransaction, deleteTransaction, saveAccount } from "@/server/mutations";
import { getControl } from "@/server/control/db";
import { createDb, migrate, MIGRATIONS, sql, type DB, type Q } from "@/server/sql";

const mocks = vi.hoisted(() => ({ q: null as unknown, session: null as { user: { id: string; email: string } } | null }));
vi.mock("@/server/db", () => ({ getQ: async () => mocks.q, getDb: async () => null }));
vi.mock("@/auth", () => ({ auth: async () => mocks.session }));

const { POST } = await import("@/app/api/attachments/route");
const { GET } = await import("@/app/api/attachments/[id]/route");
const { deleteAttachmentsAction, listAttachmentsAction } = await import("@/server/attachments-actions");

const bytes = (...head: (number | string)[]) => new Uint8Array([...head.flatMap((h) => (typeof h === "string" ? [...h].map((c) => c.charCodeAt(0)) : [h])), 1, 2, 3, 4]);
const PNG = bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a);
const PDF = bytes("%PDF-1.7");
const HEIC = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1heic");
const AVIF = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1avif");

let db: DB;
let q: Q;
let account: number;
const expense = (repeat?: Parameters<typeof createTransaction>[1]["repeat"]) =>
  createTransaction(q, { kind: "expense", description: "Mercado", amount_cents: 1000, date: "2026-12-10", paid: true, origin: { type: "account", id: account }, category_id: null, repeat });
const stored = async () => (await q.get<{ n: number }>("SELECT count(*) AS n FROM attachments"))!.n;

beforeEach(async () => {
  db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  mocks.q = q;
  mocks.session = null;
  vi.stubEnv("AUTH_DISABLED", "true");
  vi.stubEnv("VERCEL", "");
  account = await saveAccount(q, { name: "Itau" });
});

describe("attachment type", () => {
  it("reads the type from the content", () => {
    expect(attachmentType(PNG)).toBe("image/png");
    expect(attachmentType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(attachmentType(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
    expect(attachmentType(HEIC)).toBe("image/heic");
    expect(attachmentType(PDF)).toBe("application/pdf");
  });

  it("refuses anything else, including look-alikes", () => {
    for (const content of [bytes("<html>"), bytes("<svg"), bytes("MZ"), bytes("RIFF", 0, 0, 0, 0, "WAVE"), AVIF, bytes("GIF89a"), new Uint8Array()]) expect(attachmentType(content)).toBeNull();
  });

  it("keeps a plain file name with an extension of the real type", () => {
    expect(attachmentName("Nota fiscal março.PDF", "application/pdf")).toBe("Nota fiscal março.PDF");
    expect(attachmentName("..\\..\\windows/evil\r\n\".exe", "image/png")).toBe("evil.exe.png");
    expect(attachmentName("", "image/jpeg")).toBe("anexo.jpg");
    expect(attachmentName(`${"a".repeat(300)}.pdf`, "application/pdf")).toHaveLength(124);
  });

  it("formats sizes", () => {
    expect([formatFileSize(900), formatFileSize(1536), formatFileSize(1572864)]).toEqual(["900 B", "2 KB", "1,5 MB"]);
  });
});

describe("storage", () => {
  it("is an additive migration that keeps the existing rows", async () => {
    const at = MIGRATIONS.findIndex((m) => m.includes("CREATE TABLE attachments"));
    const old = createDb(":memory:");
    await old.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)");
    await old.execute(`INSERT INTO schema_version VALUES (${at})`);
    for (const m of MIGRATIONS.slice(0, at)) await old.executeMultiple(m);
    await old.execute("INSERT INTO accounts (name) VALUES ('Itau')");
    await old.execute("INSERT INTO transactions (type, description, amount_cents, date, purchase_date, account_id) VALUES ('expense', 'x', -1, '2026-12-01', '2026-12-01', 1)");
    // Before the migration the lists still work, without counts.
    expect((await withAttachmentCounts(sql(old), [{ id: 1 } as Transaction]))[0].attachment_count).toBe(0);
    await migrate(old);
    expect(await addAttachment(sql(old), { transaction_id: 1, name: "a.png", content: PNG })).toMatchObject({ id: 1 });
  });

  it("gives the same bytes back and lists only the metadata", async () => {
    const [id] = await expense();
    const saved = await addAttachment(q, { transaction_id: id, name: "recibo.png", content: PNG });
    expect(saved).toMatchObject({ transaction_id: id, name: "recibo.png", mime: "image/png", size: PNG.length });
    expect(new Uint8Array((await attachmentFile(q, saved.id))!.content)).toEqual(PNG);
    expect(Object.keys((await listAttachments(q, id))[0])).not.toContain("content");
    expect((await withAttachmentCounts(q, [{ id } as Transaction, { id: 99 } as Transaction])).map((t) => t.attachment_count)).toEqual([1, 0]);
  });

  it("refuses empty, large and unknown files, and a missing lançamento", async () => {
    const [id] = await expense();
    const large = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
    large.set(PNG);
    await expect(addAttachment(q, { transaction_id: id, name: "a", content: new Uint8Array() })).rejects.toThrow("vazio");
    await expect(addAttachment(q, { transaction_id: id, name: "a.png", content: large })).rejects.toThrow("10 MB");
    await expect(addAttachment(q, { transaction_id: id, name: "a.png", content: bytes("<html>") })).rejects.toThrow("PDF");
    await expect(addAttachment(q, { transaction_id: 999, name: "a.png", content: PNG })).rejects.toThrow("não encontrado");
    expect(await stored()).toBe(0);
  });

  it("stops at the limit of files", async () => {
    const [id] = await expense();
    for (let i = 0; i < MAX_ATTACHMENTS; i++) await addAttachment(q, { transaction_id: id, name: `${i}.pdf`, content: PDF });
    await expect(addAttachment(q, { transaction_id: id, name: "extra.pdf", content: PDF })).rejects.toThrow("até 10 anexos");
    expect(await stored()).toBe(MAX_ATTACHMENTS);
  });

  it("goes away with the lançamento, alone or in bulk", async () => {
    const [one] = await expense();
    const [two] = await expense();
    const [kept] = await expense();
    for (const id of [one, two, kept]) await addAttachment(q, { transaction_id: id, name: "a.png", content: PNG });
    await deleteTransaction(q, one);
    await bulkTransactions(q, [two], "delete");
    expect(await stored()).toBe(1);
    expect(await listAttachments(q, kept)).toHaveLength(1);
  });

  it("stays on the first lançamento of a series", async () => {
    const ids = await expense({ mode: "installment", count: 3, periodicity: "monthly" });
    await addAttachment(q, { transaction_id: ids[0], name: "a.png", content: PNG });
    await deleteTransaction(q, ids[1], "future");
    expect(await stored()).toBe(1);
  });

  it("removes only files of the given lançamento", async () => {
    const [mine] = await expense();
    const [other] = await expense();
    const a = await addAttachment(q, { transaction_id: mine, name: "a.png", content: PNG });
    const b = await addAttachment(q, { transaction_id: other, name: "b.png", content: PNG });
    await deleteAttachments(q, mine, [a.id, b.id]);
    expect(await listAttachments(q, mine)).toHaveLength(0);
    expect(await listAttachments(q, other)).toHaveLength(1);
  });
});

describe("routes", () => {
  const upload = (transaction: number | string, content: Uint8Array, headers: Record<string, string> = {}) =>
    POST(new Request(`http://localhost/api/attachments?transaction=${transaction}`, { method: "POST", body: content as BodyInit, headers: { "x-file-name": encodeURIComponent("Nota março.png"), ...headers } }));
  const download = (id: number | string, query = "") => GET(new Request(`http://localhost/api/attachments/${id}${query}`), { params: Promise.resolve({ id: String(id) }) });

  it("uploads and serves a file with safe headers", async () => {
    const [id] = await expense();
    const created = await upload(id, PNG);
    expect(created.status).toBe(201);
    const { id: file } = (await created.json()) as { id: number };
    const shown = await download(file);
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(PNG);
    expect(shown.headers.get("content-type")).toBe("image/png");
    expect(shown.headers.get("x-content-type-options")).toBe("nosniff");
    expect(shown.headers.get("cache-control")).toContain("private");
    expect(shown.headers.get("content-disposition")).toBe(`inline; filename="Nota marco.png"; filename*=UTF-8''Nota%20mar%C3%A7o.png`);
    expect((await download(file, "?download=1")).headers.get("content-disposition")).toMatch(/^attachment; /);
  });

  it("requires the session of an active user who accepted the terms, like the export", async () => {
    const [id] = await expense();
    const saved = await addAttachment(q, { transaction_id: id, name: "a.png", content: PNG });
    vi.stubEnv("AUTH_DISABLED", "");
    const control = await getControl();
    const user = (suffix: string, status: string, terms: string | null) =>
      control.execute({ sql: "INSERT INTO users (id, email, created_at, status, db_ref, terms_accepted_at) VALUES (?, ?, '2026-12-15', ?, ?, ?)", args: [`att-${suffix}`, `${suffix}@example.com`, status, `data/users/att-${suffix}.db`, terms] });
    await user("ok", "active", "2026-12-15");
    await user("terms", "active", null);
    await user("gone", "deleted", "2026-12-15");
    await control.execute("INSERT INTO subscriptions (user_id, status, updated_at) VALUES ('att-ok', 'active', '2026-12-15')");
    for (const session of [null, { user: { id: "nobody", email: "x@example.com" } }, { user: { id: "att-terms", email: "terms@example.com" } }, { user: { id: "att-gone", email: "gone@example.com" } }]) {
      mocks.session = session;
      expect((await upload(id, PNG)).status).toBe(401);
      expect((await download(saved.id)).status).toBe(401);
      expect(await listAttachmentsAction(id)).toMatchObject({ ok: false });
      expect(await deleteAttachmentsAction(id, [saved.id])).toMatchObject({ ok: false });
    }
    expect(await stored()).toBe(1);
    mocks.session = { user: { id: "att-ok", email: "ok@example.com" } };
    expect((await upload(id, PNG)).status).toBe(201);
    expect((await download(saved.id)).status).toBe(200);
  });

  it("never skips the session on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    expect((await download(1)).status).toBe(401);
  });

  it("refuses other sites, bad ids, cut and large bodies, and disguised files", async () => {
    const [id] = await expense();
    expect((await upload(id, PNG, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await upload("abc", PNG)).status).toBe(400);
    expect((await upload(id, PNG, { "content-length": String(PNG.length + 5) })).status).toBe(400);
    expect((await upload(id, PNG, { "content-length": String(MAX_ATTACHMENT_BYTES + 1) })).status).toBe(413);
    expect((await upload(id, bytes("<script>"))).status).toBe(400);
    expect((await download("abc")).status).toBe(404);
    expect(await stored()).toBe(0);
  });
});
