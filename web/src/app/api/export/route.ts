import { exportTransactionsCsv } from "@/server/api/export";
import { authorize } from "@/server/route-guard";

// "Exportar lançamentos": every transaction as CSV (Excel-friendly: BOM, semicolon, comma decimals), made by the API and streamed through.
export async function GET(request: Request) {
  const { denied } = await authorize(request, undefined, { allowDeleting: true });
  if (denied) return denied;
  return exportTransactionsCsv();
}
