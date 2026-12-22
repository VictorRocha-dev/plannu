import type { NextRequest } from "next/server";
import { ASSET_CLASSES, isQuoted, type AssetClass } from "@/domain/investments";
import { searchAssets } from "@/server/api/market";
import type { QuotedClass } from "@/server/api/market-types";
import { apiFailure } from "@/server/api/route";
import { authorize } from "@/server/route-guard";

/** Papers of B3 and coins by code or name: ?class=stock&q=petr. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const assetClass = request.nextUrl.searchParams.get("class") as AssetClass;
  if (!ASSET_CLASSES.includes(assetClass) || !isQuoted(assetClass)) return Response.json({ error: "Tipo inválido." }, { status: 400 });
  try {
    const assets = await searchAssets(assetClass as QuotedClass, request.nextUrl.searchParams.get("q") ?? "");
    if (!assets) return Response.json({ error: "A busca está fora do ar agora. Tente de novo em instantes." }, { status: 503 });
    return Response.json({ assets });
  } catch (err) {
    return apiFailure(err, { failed: { status: 503, error: "A busca está fora do ar agora. Tente de novo em instantes." } });
  }
}
