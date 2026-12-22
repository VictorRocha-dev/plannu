import { withBase } from "@/config/app-base";
import { ATTACHMENT_ERRORS, MAX_ATTACHMENT_BYTES, SIGNATURE_BYTES, attachmentType } from "@/domain/attachments";
import type { Attachment } from "@/domain/types";
import type { AttachmentItem } from "./AttachmentList";

let picked = 0;

export const savedItem = (a: Attachment): AttachmentItem => ({ key: `a${a.id}`, id: a.id, name: a.name, mime: a.mime, size: a.size });

/** Checks picked files with the server's rules, so a refused one is reported before saving. `room` is how many still fit. */
export async function readFiles(files: File[], room: number): Promise<{ items: AttachmentItem[]; errors: string[] }> {
  const items: AttachmentItem[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const mime = attachmentType(new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer()));
    const problem = file.size === 0 ? "empty" : file.size > MAX_ATTACHMENT_BYTES ? "size" : !mime ? "type" : items.length >= room ? "count" : null;
    if (problem || !mime) errors.push(`${file.name}: ${ATTACHMENT_ERRORS[problem ?? "type"]}`);
    else items.push({ key: `f${++picked}`, file, name: file.name, mime, size: file.size });
  }
  return { items, errors };
}

/** Sends the files one by one. Answers the keys that were saved and what went wrong with the others. */
export async function uploadFiles(transactionId: string, items: AttachmentItem[]): Promise<{ saved: string[]; errors: string[] }> {
  const saved: string[] = [];
  const errors: string[] = [];
  for (const item of items) {
    if (!("file" in item)) continue;
    try {
      const response = await fetch(withBase(`/api/attachments?transaction=${transactionId}`), { method: "POST", headers: { "X-File-Name": encodeURIComponent(item.name), "Content-Type": item.mime }, body: item.file });
      if (response.ok) saved.push(item.key);
      else errors.push(`${item.name}: ${((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "não foi possível enviar."}`);
    } catch {
      errors.push(`${item.name}: não foi possível enviar. Verifique a conexão.`);
    }
  }
  return { saved, errors };
}
