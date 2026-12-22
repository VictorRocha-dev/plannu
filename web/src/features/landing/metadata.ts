import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { publicSiteUrl } from "@/config/public-links";

export const LANDING_TITLE = "Plannu: controle financeiro pessoal de código aberto";
export const LANDING_DESCRIPTION = "Contas, cartões, orçamento, reserva e investimentos num app de código aberto (AGPL-3.0). Use no nosso servidor ou hospede no seu, de graça.";
export const OG_IMAGE = "/brand/plannu-og.png";
export const OG_ALT = "Plannu, finanças pessoais de código aberto, com a tela do app e o mascote Yel";

type PublicPage = {
  /** Without the brand: the root template adds " · Plannu". Use `absolute` for the full title. */
  title: string | { absolute: string };
  description: string;
  /** Path of the page, "/" for the landing page. */
  path: string;
};

/**
 * Metadata of a page search engines and assistants may read: title, description, canonical, Open Graph and X card.
 * Next merges metadata one key at a time, so `openGraph` and `twitter` must be complete here, not left to the layout.
 * While NEXT_PUBLIC_SITE_URL is empty the page publishes no address and asks not to be indexed (see `publicSiteUrl`).
 */
export function publicMetadata({ title, description, path }: PublicPage): Metadata {
  const site = publicSiteUrl();
  const shown = typeof title === "string" ? `${title} · ${brand.name}` : title.absolute;
  const base = { title, description };
  if (!site) return { ...base, robots: { index: false, follow: false } };
  return {
    ...base,
    metadataBase: new URL(site),
    alternates: { canonical: path },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: path,
      siteName: brand.name,
      title: shown,
      description,
      images: [
        { url: OG_IMAGE, width: 1200, height: 630, alt: OG_ALT },
        { url: "/brand/plannu-og-square.png", width: 1200, height: 1200, alt: OG_ALT },
      ],
    },
    twitter: { card: "summary_large_image", title: shown, description, images: [{ url: OG_IMAGE, alt: OG_ALT }] },
  };
}

/** The landing page, which search engines may index. */
export const landingMetadata = (): Metadata => publicMetadata({ title: { absolute: LANDING_TITLE }, description: LANDING_DESCRIPTION, path: "/" });
