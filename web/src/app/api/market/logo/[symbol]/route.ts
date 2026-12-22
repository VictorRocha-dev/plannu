import { isSymbol } from "@/domain/investments";
import { authorize } from "@/server/route-guard";

const MAX_BYTES = 200_000;

/** Logo of a paper of B3, or of a coin with ?crypto. Fetched here, so the browser never tells a third party what the person holds. */
export async function GET(request: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { denied } = await authorize(request, "market");
  if (denied) return denied;
  const { symbol } = await params;
  if (!isSymbol(symbol)) return new Response(null, { status: 400 });
  const crypto = new URL(request.url).searchParams.has("crypto");
  const url = crypto ? `https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color/${symbol.toLowerCase()}.svg` : `https://icons.brapi.dev/icons/${symbol}.svg`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null);
  const body = res?.ok && res.headers.get("content-type")?.includes("svg") ? await res.arrayBuffer() : null;
  if (!body || body.byteLength > MAX_BYTES) return new Response(null, { status: 404, headers: { "Cache-Control": "private, max-age=3600" } });
  return new Response(body, {
    headers: {
      "Content-Type": "image/svg+xml",
      // An SVG opened by itself is a document: this one may not run or load anything.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=604800",
    },
  });
}
