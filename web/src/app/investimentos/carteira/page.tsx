import type { Metadata } from "next";
import { PortfolioView } from "@/features/investments/portfolio/PortfolioView";
import { loadPortfolio } from "@/server/portfolio";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Carteira" };

/** ?abrir=12 opens the details of one investment. */
export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ abrir?: string | string[] }> }) {
  await pageUser();
  const [portfolio, { abrir }] = await Promise.all([loadPortfolio({ wait: true }), searchParams]);
  const id = typeof abrir === "string" ? Number(abrir) : NaN;
  return portfolio ? <PortfolioView portfolio={portfolio} initialOpen={Number.isInteger(id) ? id : null} /> : null;
}
