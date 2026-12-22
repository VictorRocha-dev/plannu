import { PLANS } from "@/features/billing/pricing";
import { brand } from "@/config/brand";
import { FAQ, PRICES } from "./content";

// schema.org data (JSON-LD) of the public pages. What Google does with it, honestly: SoftwareApplication shows rich results
// only with ratings or reviews, which Plannu does not have, and FAQ rich results ended in May 2026. So this is not for stars
// in the results: it states, in a form machines read without guessing, what Plannu is, what it costs and under which licence.

const LICENSE_URL = "https://www.gnu.org/licenses/agpl-3.0.html";

type Source = { siteUrl: string | null; sourceUrl: string | null };

const at = (site: string | null, path: string) => (site ? `${site}${path}` : undefined);
/** Properties that only exist once the site has an address. */
const withSite = (site: string | null, build: (site: string) => Record<string, unknown>) => (site ? build(site) : {});

const organization = ({ siteUrl, sourceUrl }: Source) => ({
  "@type": "Organization",
  "@id": at(siteUrl, "/#organization"),
  name: brand.name,
  ...withSite(siteUrl, (site) => ({ url: site, logo: `${site}/brand/icon-512.png` })),
  ...(sourceUrl ? { sameAs: [sourceUrl] } : {}),
});

const website = ({ siteUrl }: Source) => ({
  "@type": "WebSite",
  "@id": at(siteUrl, "/#website"),
  name: brand.name,
  inLanguage: "pt-BR",
  ...withSite(siteUrl, (site) => ({ url: site, publisher: { "@id": `${site}/#organization` } })),
});

/** schema.org SoftwareApplication of the product: the two ways to use it and, once public, where the code is. */
export function softwareApplication({ siteUrl, sourceUrl, description }: Source & { description: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": at(siteUrl, "/#app"),
    name: brand.name,
    description,
    applicationCategory: "FinanceApplication",
    applicationSubCategory: "Finanças pessoais",
    operatingSystem: "Web",
    inLanguage: "pt-BR",
    license: LICENSE_URL,
    isAccessibleForFree: true,
    featureList: [...PRICES.self.included.items],
    ...withSite(siteUrl, (site) => ({ url: site, screenshot: `${site}/brand/plannu-og.png`, publisher: { "@id": `${site}/#organization` } })),
    ...(sourceUrl ? { codeRepository: sourceUrl } : {}),
    offers: [
      { "@type": "Offer", name: PRICES.self.name, description: "Código aberto: você instala e cuida do servidor.", price: "0", priceCurrency: "BRL" },
      {
        "@type": "Offer",
        name: `${PRICES.cloud.name} mensal`,
        description: "No servidor do Plannu, por assinatura mensal sem fidelidade.",
        price: (PLANS.monthly.chargeCents / 100).toFixed(2),
        priceCurrency: "BRL",
        priceSpecification: { "@type": "UnitPriceSpecification", price: (PLANS.monthly.chargeCents / 100).toFixed(2), priceCurrency: "BRL", billingDuration: "P1M" },
      },
      {
        "@type": "Offer",
        name: `${PRICES.cloud.name} anual`,
        description: "No servidor do Plannu, por assinatura anual, que sai mais barata que doze meses do plano mensal.",
        price: (PLANS.yearly.chargeCents / 100).toFixed(2),
        priceCurrency: "BRL",
        priceSpecification: { "@type": "UnitPriceSpecification", price: (PLANS.yearly.chargeCents / 100).toFixed(2), priceCurrency: "BRL", billingDuration: "P1Y" },
      },
    ],
  };
}

/** The questions the landing page really answers, so the structured data can never drift from the text on the page. */
export const faqPage = () => ({
  "@type": "FAQPage",
  mainEntity: FAQ.items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

/** Everything the landing page declares, in one graph. */
export function landingGraph({ siteUrl, sourceUrl, description }: Source & { description: string }) {
  const { "@context": context, ...app } = softwareApplication({ siteUrl, sourceUrl, description });
  return { "@context": context, "@graph": [organization({ siteUrl, sourceUrl }), website({ siteUrl, sourceUrl }), app, faqPage()] };
}

/** Home > page, for the public pages one level down. Null without a site address: a breadcrumb needs absolute URLs. */
export function breadcrumbs(siteUrl: string | null, name: string, path: string) {
  if (!siteUrl) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: brand.name, item: siteUrl },
      { "@type": "ListItem", position: 2, name, item: `${siteUrl}${path}` },
    ],
  };
}
