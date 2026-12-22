"use server";

import type { Attachment } from "@/domain/types";
import { MAX_ATTACHMENTS } from "@/domain/attachments";
import { changeAction, readAction } from "./action-guard";
import type { ActionResult } from "./actions";
import { deleteAttachments, listAttachments } from "./attachments";
import * as v from "./validation";

export async function listAttachmentsAction(transactionId: number): Promise<ActionResult<Attachment[]>> {
  return readAction((q) => listAttachments(q, v.check(v.id, transactionId)), "Não foi possível carregar os anexos.");
}

export async function deleteAttachmentsAction(transactionId: number, ids: number[]): Promise<ActionResult> {
  return changeAction(async (q) => {
    await deleteAttachments(q, v.check(v.id, transactionId), v.check(v.ids.max(MAX_ATTACHMENTS * 10), ids));
    return null;
  }, "Não foi possível remover o anexo.");
}
