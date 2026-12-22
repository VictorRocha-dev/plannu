import { attachmentFile } from "@/server/attachments";
import { getQ } from "@/server/db";
import { authorize } from "@/server/route-guard";

/** RFC 5987 value: everything outside the safe set is percent-encoded. */
const encodeName = (name: string) => encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The file itself, shown in the browser; `?download=1` saves it instead. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  const id = Number((await params).id);
  const file = Number.isInteger(id) && id > 0 ? await attachmentFile(await getQ(), id) : undefined;
  if (!file) return Response.json({ error: "Anexo não encontrado." }, { status: 404 });
  const disposition = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
  const ascii = file.name.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return new Response(file.content, {
    headers: {
      "Content-Type": file.mime,
      "Content-Length": String(file.content.byteLength),
      "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeName(file.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache",
    },
  });
}
