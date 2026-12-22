import type { NextRequest } from "next/server";
import { ASSET_CLASSES, isQuoted, isSymbol, type AssetClass } from "@/domain/investments";
import { historyOf } from "@/server/api/market";
import { HISTORY_RANGES, type HistoryRange, type QuotedClass } from "@/server/api/market-types";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

/** Prices and dividends of one paper: ?class=fii&symbol=HGLG11&range=6m. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const params = request.nextUrl.searchParams;
  const assetClass = params.get("class") as AssetClass;
  const symbol = params.get("symbol") ?? "";
  const range = params.get("range") as HistoryRange;
  if (!ASSET_CLASSES.includes(assetClass) || !isQuoted(assetClass) || !isSymbol(symbol) || !HISTORY_RANGES.includes(range)) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  try {
    const history = await historyOf({ class: assetClass as QuotedClass, symbol }, range);
    if (!history) return Response.json({ error: "O histórico está fora do ar agora. Tente de novo em instantes." }, { status: 503 });
    return Response.json(history);
  } catch (err) {
    return apiFailure(err, { failed: { status: 503, error: "O histórico está fora do ar agora. Tente de novo em instantes." } });
  }
}
