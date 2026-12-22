import { ATTACHMENT_ERRORS, MAX_ATTACHMENT_BYTES } from "@/domain/attachments";
import { addAttachment } from "@/server/attachments";
import { requireWritable, subscriptionErrorMessage } from "@/server/billing/access";
import { getQ } from "@/server/db";
import { InputError } from "@/server/mutations";
import { authorize } from "@/server/route-guard";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Adds one file to a lançamento: `POST /api/attachments?transaction=12`, the file as the raw body and its URL-encoded name in
 * X-File-Name. One file per request and no multipart envelope: the proxy buffers at most 10 MB of a body, the limit of a file.
 */
export async function POST(request: Request) {
  const { denied } = await authorize(request, "upload");
  if (denied) return denied;
  // A page of another site could post here while the app runs without login.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail("Origem não permitida.", 403);

  const transaction = Number(new URL(request.url).searchParams.get("transaction"));
  if (!Number.isInteger(transaction) || transaction <= 0) return fail("Lançamento inválido.", 400);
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
    return Response.json(await addAttachment(await getQ(), { transaction_id: transaction, name, content }), { status: 201 });
  } catch (err) {
    if (err instanceof InputError) return fail(err.message, 400);
    const subscription = subscriptionErrorMessage(err);
    if (subscription) return fail(subscription, 403);
    console.error(err);
    return fail("Não foi possível anexar o arquivo.", 500);
  }
}
