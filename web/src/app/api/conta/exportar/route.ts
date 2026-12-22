import { exportDataArchive } from "@/server/api/export";
import { authorize } from "@/server/route-guard";

/** "Exportar meus dados": a ZIP with every table in JSON and the attachments, made by the API and streamed through. */
export async function GET(request: Request) {
  const { denied } = await authorize(request, "import", { allowDeleting: true });
  if (denied) return denied;
  return exportDataArchive();
}
