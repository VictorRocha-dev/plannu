import { isId } from "@/domain/ids";
import { attachmentFile } from "@/server/api/attachments";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

const NOT_FOUND = "Anexo não encontrado.";

/** The file itself, shown in the browser; `?download=1` saves it instead. The API sends the headers that keep it inert (nosniff, sandbox). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  const id = (await params).id;
  if (!isId(id)) return Response.json({ error: NOT_FOUND }, { status: 404 });
  try {
    const file = await attachmentFile(id, { download: new URL(request.url).searchParams.has("download") });
    return file ?? Response.json({ error: NOT_FOUND }, { status: 404 });
  } catch (err) {
    return apiFailure(err, { notFound: NOT_FOUND, failed: { status: 502, error: "Não foi possível abrir o anexo. Tente de novo." } });
  }
}
