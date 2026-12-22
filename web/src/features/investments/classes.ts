import { BitcoinIcon, BriefcaseIcon, BuildingsIcon, ChartLineIcon, GlobalIcon, LandmarkIcon, LayersIcon, type IconType } from "@/components/icons";
import type { AssetClass, FixedProduct, IndexKind } from "@/domain/investments";
import type { QuotedClass } from "@/server/api/market-types";

// What each kind of investment is called and how it is drawn. Plain words: the page is for people who never invested.

export type ClassInfo = {
  /** Name of the group in the lists. */
  title: string;
  /** Short name for tight places: "FIIs · 37,1%". */
  short: string;
  /** One plain line on what it is. */
  description: string;
  /** What one unit is called, for "100 ações". Null for the classes followed by value. */
  unit: [one: string, many: string] | null;
  icon: IconType;
  /** Categorical color, hex without "#". Never green. */
  color: string;
};

/**
 * One categorical palette from Plannu's orange and indigo, never green. Every color reaches 3:1 on the light and dark surfaces.
 * The closest pairs for color-blind people (indigo and violet, blue and mauve) are told apart by the names always shown beside them.
 * Crypto takes the brand orange; real estate funds a brick tone.
 */
export const CLASS_INFO: Record<AssetClass, ClassInfo> = {
  fixed: { title: "Renda fixa", short: "Renda fixa", description: "CDB, Tesouro, LCI, poupança ou a caixinha do banco.", unit: null, icon: LandmarkIcon, color: "5468dc" },
  fund: { title: "Fundos", short: "Fundos", description: "Um gestor investe o dinheiro de muitas pessoas juntas.", unit: null, icon: BriefcaseIcon, color: "8c7f9e" },
  stock: { title: "Ações", short: "Ações", description: "Um pedacinho de uma empresa.", unit: ["ação", "ações"], icon: ChartLineIcon, color: "1f8fb8" },
  fii: { title: "Fundos imobiliários", short: "FIIs", description: "Um pedacinho de imóveis, como galpões e shoppings.", unit: ["cota", "cotas"], icon: BuildingsIcon, color: "b8501f" },
  etf: { title: "ETFs", short: "ETFs", description: "Um pacote pronto com vários investimentos de uma vez.", unit: ["cota", "cotas"], icon: LayersIcon, color: "a070e0" },
  bdr: { title: "BDRs", short: "BDRs", description: "Empresas de fora do Brasil, compradas aqui.", unit: ["BDR", "BDRs"], icon: GlobalIcon, color: "c23f86" },
  crypto: { title: "Cripto", short: "Cripto", description: "Moedas digitais, como o bitcoin.", unit: ["unidade", "unidades"], icon: BitcoinIcon, color: "ec5f1f" },
};

/** Every kind, in the order the person reads them: the ones that yield by themselves first. */
export const CLASS_ORDER: AssetClass[] = ["fixed", "fund", "stock", "fii", "etf", "bdr", "crypto"];

/** Kinds with a price on the market, in the order of the tabs of "Buscar". */
export const QUOTED_CLASSES: QuotedClass[] = ["stock", "fii", "etf", "bdr", "crypto"];

/** Part of the address of an asset page: /investimentos/ativo/fiis/HGLG11. */
export const CLASS_SLUGS: Record<QuotedClass, string> = { stock: "acoes", fii: "fiis", etf: "etfs", bdr: "bdrs", crypto: "cripto" };

export const classFromSlug = (slug: string): QuotedClass | null => QUOTED_CLASSES.find((c) => CLASS_SLUGS[c] === slug) ?? null;

export const assetPath = (assetClass: QuotedClass, symbol: string) => `/investimentos/ativo/${CLASS_SLUGS[assetClass]}/${encodeURIComponent(symbol)}`;

export const PRODUCT_NAMES: Record<FixedProduct, string> = {
  cdb: "CDB",
  treasury: "Tesouro Direto",
  lci: "LCI",
  lca: "LCA",
  savings: "Poupança",
  box: "Caixinha ou cofrinho",
  debenture: "Debênture",
  other: "Outro",
};

/** In the order of the list: the most common first. */
export const PRODUCT_ORDER: FixedProduct[] = ["cdb", "treasury", "box", "savings", "lci", "lca", "debenture", "other"];

export const INDEX_NAMES: Record<IndexKind, string> = {
  cdi: "% do CDI",
  selic: "% da Selic",
  prefixed: "Prefixado, % ao ano",
  ipca: "IPCA + % ao ano",
  savings: "Poupança",
};

/** Quoted classes accept fractions only for coins. */
export const quantityDecimals = (assetClass: AssetClass) => (assetClass === "crypto" ? 8 : 0);

const rateFor = (index: IndexKind) => (index === "cdi" || index === "selic" ? 1 : null);
const indexFor = (product: FixedProduct): IndexKind => (product === "treasury" ? "selic" : product === "savings" ? "savings" : "cdi");

type Terms = { product: FixedProduct; index: IndexKind; rate: number | null; maturity: string };

/** What follows a change of product or index: the usual index of the product, the usual rate of the index. Poupança has no end. */
export function followTerms(before: Terms, patch: Partial<Terms>): Partial<Terms> {
  if (patch.product !== undefined && patch.product !== before.product) {
    const index = indexFor(patch.product);
    return { index, rate: rateFor(index), ...(patch.product === "savings" ? { maturity: "" } : {}) };
  }
  if (patch.index !== undefined && patch.index !== before.index && patch.rate === undefined) return { rate: rateFor(patch.index) };
  return {};
}
