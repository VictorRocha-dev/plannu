import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/config/public-links";
import { AI_CRAWLERS, PRIVATE_PATHS } from "@/features/seo/crawlers";

/**
 * Crawlers may read the public pages and nothing of the app or the API. Search and answer bots, and the training ones, are
 * all welcome (see crawlers.ts). While the site address is not set the whole site asks to be left alone.
 */
export default function robots(): MetadataRoute.Robots {
  const site = publicSiteUrl();
  if (!site) return { rules: { userAgent: "*", disallow: "/" } };
  const rule = (userAgent: string) => ({ userAgent, allow: "/", disallow: [...PRIVATE_PATHS] });
  return { rules: ["*", ...AI_CRAWLERS.map((c) => c.agent)].map(rule), sitemap: `${site}/sitemap.xml` };
}
