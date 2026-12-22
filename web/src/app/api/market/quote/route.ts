import type { NextRequest } from "next/server";
import { todayIso } from "@/domain/dates";
import { ASSET_CLASSES, isQuoted, isSymbol, type AssetClass } from "@/domain/investments";
import { getQ } from "@/server/db";
import { provider } from "@/server/market/provider";
import { closeOn, quoteOf } from "@/server/market/store";
import type { QuotedClass } from "@/server/market/types";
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
  const q = await getQ();
  const asset = { class: assetClass as QuotedClass, symbol };
  const [quote, close] = await Promise.all([quoteOf(q, provider, asset), date ? closeOn(q, provider, asset, date, today) : null]);
  if (!quote && !close) return Response.json({ error: "O preço está fora do ar agora. Tente de novo em instantes." }, { status: 503 });
  return Response.json({ quote: quote?.data ?? null, stale: quote?.stale ?? false, close });
}
