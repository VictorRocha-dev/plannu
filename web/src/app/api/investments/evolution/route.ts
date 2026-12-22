import type { NextRequest } from "next/server";
import { readEvolution } from "@/server/api/investments";
import { HISTORY_RANGES, type HistoryRange } from "@/server/api/market-types";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

/** What the portfolio was worth over a range: ?range=1m. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  const range = request.nextUrl.searchParams.get("range") as HistoryRange;
  if (!HISTORY_RANGES.includes(range)) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  try {
    return Response.json(await readEvolution(range));
  } catch (err) {
    return apiFailure(err, { failed: { status: 502, error: "A evolução está fora do ar agora. Tente de novo em instantes." } });
  }
}
