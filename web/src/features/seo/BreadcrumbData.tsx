import { publicSiteUrl } from "@/config/public-links";
import { breadcrumbs } from "@/features/landing/structured-data";
import { JsonLd } from "./JsonLd";

/** "Plannu > name" for a public page one level below the home, in the layout of that route. */
export function BreadcrumbData({ name, path }: { name: string; path: string }) {
  return <JsonLd data={breadcrumbs(publicSiteUrl(), name, path)} />;
}
