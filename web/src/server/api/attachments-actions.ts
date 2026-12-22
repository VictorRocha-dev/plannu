"use server";

import type { Attachment } from "@/domain/types";
import { apiRead, type ActionResult } from "./action";
import { deleteAttachments, listAttachments } from "./attachments";

// Server actions of the attachments over the Spring API. Same names and answers as the ones in attachments-actions.ts, with string ids.

export async function listAttachmentsAction(transactionId: string): Promise<ActionResult<Attachment[]>> {
  return apiRead(() => listAttachments(transactionId), "Não foi possível carregar os anexos.");
}

/** No page refresh, as before: the dialog updates its own list. */
export async function deleteAttachmentsAction(transactionId: string, ids: string[]): Promise<ActionResult<null>> {
  return apiRead(async () => {
    await deleteAttachments(transactionId, ids);
    return null;
  }, "Não foi possível remover o anexo.");
}
