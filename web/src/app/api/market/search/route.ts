import type { NextRequest } from "next/server";
import { ASSET_CLASSES, isQuoted, type AssetClass } from "@/domain/investments";
import { getQ } from "@/server/db";
import { provider } from "@/server/market/provider";
import { searchAssets } from "@/server/market/store";
import type { QuotedClass } from "@/server/market/types";
import { authorize } from "@/server/route-guard";

/** Papers of B3 and coins by code or name: ?class=stock&q=petr. */
export async function GET(request: NextRequest) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const assetClass = request.nextUrl.searchParams.get("class") as AssetClass;
  if (!ASSET_CLASSES.includes(assetClass) || !isQuoted(assetClass)) return Response.json({ error: "Tipo inválido." }, { status: 400 });
  const assets = await searchAssets(await getQ(), provider, assetClass as QuotedClass, request.nextUrl.searchParams.get("q") ?? "");
  if (!assets) return Response.json({ error: "A busca está fora do ar agora. Tente de novo em instantes." }, { status: 503 });
  return Response.json({ assets });
}
