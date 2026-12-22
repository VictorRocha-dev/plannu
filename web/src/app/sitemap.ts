import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/config/public-links";
import { PUBLIC_PATHS } from "@/features/seo/crawlers";

/** The public pages, for search engines. Empty while the site address is not set. No dates: a made-up date is worse than none. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicSiteUrl();
  if (!site) return [];
  return PUBLIC_PATHS.map((path) => ({ url: path === "/" ? site : `${site}${path}` }));
}
