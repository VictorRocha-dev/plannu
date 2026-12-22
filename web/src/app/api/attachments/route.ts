import { ATTACHMENT_ERRORS, MAX_ATTACHMENT_BYTES } from "@/domain/attachments";
import { isId } from "@/domain/ids";
import { addAttachment } from "@/server/api/attachments";
import { apiFailure } from "@/server/api/route";
import { requireWritable, subscriptionErrorMessage } from "@/server/billing/access";
import { authorize } from "@/server/route-guard";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Adds one file to a lançamento: `POST /api/attachments?transaction={id}`, the file as the raw body and its URL-encoded name in
 * X-File-Name. One file per request and no multipart envelope: the proxy buffers at most 10 MB of a body, the limit of a file.
 */
export async function POST(request: Request) {
  const { denied } = await authorize(request, "upload");
  if (denied) return denied;
  // A page of another site could post here while the app runs without login.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail("Origem não permitida.", 403);

  const transaction = new URL(request.url).searchParams.get("transaction");
  if (!isId(transaction)) return fail("Lançamento inválido.", 400);
  const declared = Number(request.headers.get("content-length") ?? NaN);
  if (declared > MAX_ATTACHMENT_BYTES) return fail(ATTACHMENT_ERRORS.size, 413);

  let name = "";
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") ?? "");
  } catch {
    // Malformed escape: the file gets the default name.
  }
  try {
    await requireWritable();
    const content = new Uint8Array(await request.arrayBuffer());
    if (!Number.isNaN(declared) && declared !== content.length) return fail("O envio foi interrompido. Tente de novo.", 400);
    return Response.json(await addAttachment({ transaction_id: transaction, name, content, content_length: content.length }), { status: 201 });
  } catch (err) {
    const subscription = subscriptionErrorMessage(err);
    if (subscription) return fail(subscription, 403);
    return apiFailure(err, { notFound: "Lançamento inválido.", failed: { status: 500, error: "Não foi possível anexar o arquivo." } });
  }
}
