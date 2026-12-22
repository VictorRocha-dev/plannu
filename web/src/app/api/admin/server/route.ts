import { readServerStatus } from "@/server/api/admin";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

/** How the server is doing now, for the panel's "Servidor" section, which asks again every 15 seconds. The API checks the admin role. */
export async function GET(request: Request) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  try {
    return Response.json(await readServerStatus(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, { notFound: "Não encontrado.", failed: { status: 503, error: "Não foi possível ler o servidor agora." } });
  }
}
