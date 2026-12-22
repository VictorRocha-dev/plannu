import { getQ } from "@/server/db";
import { exportEntries } from "@/server/data-export";
import { authorize } from "@/server/route-guard";
import { zipStream } from "@/server/zip";

/** "Exportar meus dados": a ZIP with every table in JSON and the attachments, written while it is sent. */
export async function GET(request: Request) {
  const { denied } = await authorize(request, "import");
  if (denied) return denied;
  const q = await getQ();
  const parts = zipStream(exportEntries(q));
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await parts.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (err) {
        console.error(err);
        controller.error(err);
      }
    },
  });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="plannu-meus-dados-${day}.zip"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
