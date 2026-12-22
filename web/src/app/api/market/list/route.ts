import type { NextRequest } from "next/server";
import { ASSET_CLASSES, isQuoted, type AssetClass } from "@/domain/investments";
import { browseAssets } from "@/server/api/market";
import type { QuotedClass } from "@/server/api/market-types";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

const MAX_LIMIT = 100;

/** The market to scroll through, a page at a time: ?class=fii&q=&offset=0&limit=40. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const params = request.nextUrl.searchParams;
  const assetClass = params.get("class") as AssetClass;
  const offset = Number(params.get("offset") ?? 0);
  const limit = Number(params.get("limit") ?? 40);
  if (!ASSET_CLASSES.includes(assetClass) || !isQuoted(assetClass) || !Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  try {
    const page = await browseAssets(assetClass as QuotedClass, params.get("q") ?? "", offset, limit);
    if (!page) return Response.json({ error: "A lista está fora do ar agora. Tente de novo em instantes." }, { status: 503 });
    return Response.json(page);
  } catch (err) {
    return apiFailure(err, { failed: { status: 503, error: "A lista está fora do ar agora. Tente de novo em instantes." } });
  }
}
