import type { Metadata } from "next";
import { isId } from "@/domain/ids";
import { PortfolioView } from "@/features/investments/portfolio/PortfolioView";
import { loadPortfolio } from "@/server/api/investments";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Carteira" };

/** ?abrir={id} opens the details of one investment. */
export default withApi(async function PortfolioPage({ searchParams }: { searchParams: Promise<{ abrir?: string | string[] }> }) {
  await pageUser();
  const [portfolio, { abrir }] = await Promise.all([loadPortfolio({ wait: true }), searchParams]);
  return portfolio ? <PortfolioView portfolio={portfolio} initialOpen={isId(abrir) ? abrir : null} /> : null;
});
