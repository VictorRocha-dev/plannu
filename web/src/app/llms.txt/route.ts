import { demoUrl, publicSiteUrl, sourceUrl } from "@/config/public-links";
import { llmsTxt } from "@/features/seo/llms";

export const dynamic = "force-dynamic";

/** /llms.txt: a factual description of Plannu for assistants (llmstxt.org). The proxy does not run on .txt files. */
export function GET() {
  return new Response(llmsTxt({ siteUrl: publicSiteUrl(), sourceUrl: sourceUrl(), demoUrl: demoUrl() }), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
