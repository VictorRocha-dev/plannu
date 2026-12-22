import type { NextRequest } from "next/server";
import { getQ } from "@/server/db";
import { readEvolution } from "@/server/evolution";
import { provider } from "@/server/market/provider";
import { HISTORY_RANGES, type HistoryRange } from "@/server/market/types";
import { authorize } from "@/server/route-guard";

/** What the portfolio was worth over a range: ?range=1m. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  const range = request.nextUrl.searchParams.get("range") as HistoryRange;
  if (!HISTORY_RANGES.includes(range)) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  return Response.json(await readEvolution(await getQ(), provider, range));
}
