// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { ATTACHMENT_ERRORS, MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, attachmentName, attachmentType } from "@/domain/attachments";
import type { Attachment, Transaction } from "@/domain/types";
import { InputError } from "./mutations";
import type { Q } from "./sql";

// Attachments of a lançamento. The content lives in the same database (a backup of the file has everything) and is only read
// by `attachmentFile`; every other query names the metadata columns.

const METADATA = "id, transaction_id, name, mime, size, created_at";

export const listAttachments = (q: Q, transactionId: number) => q.all<Attachment>(`SELECT ${METADATA} FROM attachments WHERE transaction_id = ? ORDER BY id`, [transactionId]);

/** Fills `attachment_count` on listed rows, from the index alone. */
export async function withAttachmentCounts(q: Q, rows: Transaction[]): Promise<Transaction[]> {
  if (!rows.length) return rows;
  // A server that was already running when the table was added only migrates when it restarts: until then the lists still work.
  const counts = await q.all<{ transaction_id: number; n: number }>("SELECT transaction_id, count(*) AS n FROM attachments GROUP BY transaction_id").catch((err: unknown) => {
    if (String(err).includes("no such table: attachments")) return [];
    throw err;
  });
  const byId = new Map(counts.map((c) => [c.transaction_id, c.n]));
  return rows.map((row) => ({ ...row, attachment_count: byId.get(row.id) ?? 0 }));
}

/** Saves one file on a lançamento. The type comes from the content, and the limit is checked in the same statement as the insert. */
export async function addAttachment(q: Q, input: { transaction_id: number; name: string; content: Uint8Array }): Promise<Attachment> {
  const { transaction_id, content } = input;
  if (content.length === 0) throw new InputError(ATTACHMENT_ERRORS.empty);
  if (content.length > MAX_ATTACHMENT_BYTES) throw new InputError(ATTACHMENT_ERRORS.size);
  const mime = attachmentType(content);
  if (!mime) throw new InputError(ATTACHMENT_ERRORS.type);
  if (!(await q.get("SELECT 1 FROM transactions WHERE id = ?", [transaction_id]))) throw new InputError("Lançamento não encontrado.");
  const { changes, lastInsertRowid } = await q.run(
    `INSERT INTO attachments (transaction_id, name, mime, size, content)
     SELECT ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM attachments WHERE transaction_id = ?) < ?`,
    [transaction_id, attachmentName(input.name, mime), mime, content.length, content, transaction_id, MAX_ATTACHMENTS],
  );
  if (!changes) throw new InputError(ATTACHMENT_ERRORS.count);
  return (await q.get<Attachment>(`SELECT ${METADATA} FROM attachments WHERE id = ?`, [lastInsertRowid]))!;
}

export const attachmentFile = (q: Q, id: number) => q.get<{ name: string; mime: string; content: ArrayBuffer }>("SELECT name, mime, content FROM attachments WHERE id = ?", [id]);

/** Removes files of one lançamento; ids of another one are ignored. */
export async function deleteAttachments(q: Q, transactionId: number, ids: number[]) {
  for (const id of ids) await q.run("DELETE FROM attachments WHERE id = ? AND transaction_id = ?", [id, transactionId]);
}
