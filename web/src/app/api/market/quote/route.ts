import type { NextRequest } from "next/server";
import { todayIso } from "@/domain/dates";
import { ASSET_CLASSES, isQuoted, isSymbol, type AssetClass } from "@/domain/investments";
import { readQuote } from "@/server/api/market";
import type { QuotedClass } from "@/server/api/market-types";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

/** Last price of a paper or coin: ?class=stock&symbol=PETR4. With &date=2026-03-02, also its close on that day. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const params = request.nextUrl.searchParams;
  const assetClass = params.get("class") as AssetClass;
  const symbol = params.get("symbol") ?? "";
  const date = params.get("date");
  const today = todayIso();
  if (!ASSET_CLASSES.includes(assetClass) || !isQuoted(assetClass) || !isSymbol(symbol) || (date !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today))) {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const unavailable = "O preço está fora do ar agora. Tente de novo em instantes.";
  try {
    const answer = await readQuote({ class: assetClass as QuotedClass, symbol }, date);
    if (!answer || (!answer.quote && !answer.close)) return Response.json({ error: unavailable }, { status: 503 });
    return Response.json({ quote: answer.quote, stale: answer.stale, close: answer.close });
  } catch (err) {
    return apiFailure(err, { failed: { status: 503, error: unavailable } });
  }
}
