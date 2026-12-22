import type { Metadata } from "next";
import { HomeView } from "@/features/investments/home/HomeView";
import { loadPortfolio } from "@/server/portfolio";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Investimentos" };

export default async function InvestmentsHomePage() {
  await pageUser();
  const portfolio = await loadPortfolio({ wait: true });
  return portfolio ? <HomeView portfolio={portfolio} /> : null;
}
