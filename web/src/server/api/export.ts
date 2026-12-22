import "server-only";
import { ApiError, apiRawFetch } from "../api-client";

// "Exportar lançamentos" (CSV) and "Exportar meus dados" (ZIP) from the Spring API. The file is streamed through the web
// with the user's token, never held in memory, and the browser gets the same names and headers as before.

const fail = (status: number, error: string) => Response.json({ error }, { status });

type Download = { path: "/export/transactions" | "/export/data"; accept: string; headers: Record<string, string> };

async function download({ path, accept, headers }: Download): Promise<Response> {
  try {
    const file = await apiRawFetch(path, { method: "GET", accept });
    return new Response(file.body, { headers });
  } catch (error) {
    // The API's own message stays in the log; the person gets a generic one.
    console.error(error);
    const status = error instanceof ApiError ? error.status : 502;
    if (status === 401) return fail(401, "Não autenticado.");
    if (status === 429) return fail(429, "Muitas tentativas. Espere um pouco e tente de novo.");
    return fail(status === 403 ? 403 : 502, "Não foi possível gerar o arquivo. Tente de novo.");
  }
}

/** Every transaction as CSV (Excel-friendly: BOM, semicolon, comma decimals): `plannu-lancamentos.csv`. */
export function exportTransactionsCsv(): Promise<Response> {
  return download({
    path: "/export/transactions",
    accept: "text/csv",
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="plannu-lancamentos.csv"` },
  });
}

/** A ZIP with every table in JSON and the attachments: `plannu-meus-dados-YYYY-MM-DD.zip`. */
export function exportDataArchive(now = new Date()): Promise<Response> {
  const day = now.toISOString().slice(0, 10);
  return download({
    path: "/export/data",
    accept: "application/zip",
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="plannu-meus-dados-${day}.zip"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
