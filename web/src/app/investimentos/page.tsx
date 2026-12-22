import type { Metadata } from "next";
import { HomeView } from "@/features/investments/home/HomeView";
import { loadPortfolio } from "@/server/api/investments";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Investimentos" };

export default withApi(async function InvestmentsHomePage() {
  await pageUser();
  const portfolio = await loadPortfolio({ wait: true });
  return portfolio ? <HomeView portfolio={portfolio} /> : null;
});
