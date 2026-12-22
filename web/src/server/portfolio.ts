import "server-only";
import { after } from "next/server";
import { todayIso } from "@/domain/dates";
import { getQ } from "./db";
import { readPortfolio, refreshMarket, type Portfolio } from "./investments";
import { provider } from "./market/provider";

/** How long a page waits for new prices before showing the ones it has. */
const PATIENCE = 2500;

/** The portfolio for a page. With `wait` it gives the market a moment; without, new prices are fetched after the page is sent. */
export async function loadPortfolio({ wait }: { wait: boolean }): Promise<Portfolio | null> {
  const q = await getQ();
  const today = todayIso();
  const refresh = () => refreshMarket(q, provider, today).catch((err) => console.warn("Market refresh failed", err));
  if (!wait) {
    const portfolio = await readPortfolio(q, provider, today);
    if (portfolio) after(refresh);
    return portfolio;
  }
  const running = refresh();
  after(() => running);
  await Promise.race([running, new Promise((done) => setTimeout(done, PATIENCE))]);
  return readPortfolio(q, provider, today);
}
