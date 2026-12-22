import "server-only";
import type { Attachment, Transaction } from "@/domain/types";
import { ApiError, apiFetch } from "../api-client";
import { query, segment } from "./http";
import { apiRawFetch } from "../api-client";
import type { Schemas, WithApiIds } from "./types";

// Attachments of a lançamento on the Spring API. The type of a file comes from its content, and the size and count limits are
// checked there; the files travel as raw bodies (no multipart), with the user's token.

type AttachmentPayload = Schemas["AttachmentResponse"];

const toAttachment = (a: AttachmentPayload): WithApiIds<Attachment> => ({ id: a.id, transaction_id: a.transactionId, name: a.name, mime: a.mime, size: a.size, created_at: a.createdAt });

export async function listAttachments(transactionId: string): Promise<WithApiIds<Attachment>[]> {
  return (await apiFetch<AttachmentPayload[]>(`/transactions/${segment(transactionId)}/attachments`)).map(toAttachment);
}

/** Listed rows already carry `attachment_count` (the API fills it), so there is nothing to add. */
export async function withAttachmentCounts<T extends WithApiIds<Transaction>>(rows: T[]): Promise<T[]> {
  return rows;
}

export type NewAttachment = {
  transaction_id: string;
  name: string;
  /** The bytes, or the request's body as a stream (with `content_length`) so a large file never sits in memory. */
  content: Uint8Array | ReadableStream<Uint8Array>;
  /** Bytes the body will have; the API answers 413 above 10 MB before reading it. */
  content_length?: number;
};

/** Saves one file on a lançamento. The API recognizes the type, checks the limits and keeps the name as a label. */
export async function addAttachment(input: NewAttachment): Promise<WithApiIds<Attachment>> {
  const response = await apiRawFetch(`/transactions/${segment(input.transaction_id)}/attachments`, {
    method: "POST",
    body: input.content,
    contentLength: input.content_length ?? (input.content instanceof Uint8Array ? input.content.length : undefined),
    headers: { "X-File-Name": encodeURIComponent(input.name) },
  });
  return toAttachment((await response.json()) as AttachmentPayload);
}

/** Removes files of one lançamento; ids of another one are ignored. */
export async function deleteAttachments(transactionId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await apiFetch(`/transactions/${segment(transactionId)}/attachments${query({ ids })}`, { method: "DELETE" });
}

/** The headers of the API's answer that keep a file inert in the browser, and the ones that name it. */
const FILE_HEADERS = ["content-type", "content-length", "content-disposition", "x-content-type-options", "content-security-policy", "cache-control"];

/**
 * The file itself, streamed from the API for a Route Handler to return: shown in the browser, or saved with `download`.
 * Keeps the API's security headers (nosniff, sandbox CSP, private cache). Null when there is no such file.
 */
export async function attachmentFile(id: string, options: { download?: boolean } = {}): Promise<Response | null> {
  const upstream = await apiRawFetch(`/attachments/${segment(id)}${query({ download: options.download ? "1" : undefined })}`, { method: "GET", accept: "*/*" }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!upstream) return null;
  const headers = new Headers();
  for (const name of FILE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers });
}
