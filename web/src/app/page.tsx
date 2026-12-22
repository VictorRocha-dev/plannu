import { OverviewView } from "@/features/overview/OverviewView";
import { firstDay, lastDay, monthOf, todayIso } from "@/domain/dates";
import { readBudgetMonth } from "@/server/budget";
import { getQ } from "@/server/db";
import { loadPortfolio } from "@/server/portfolio";
import { cardSummaries, categoryTotals, listAccounts, monthTotals, pendingItems } from "@/server/repo";
import { readReserve } from "@/server/reserve";
import { redirect } from "next/navigation";
import { WelcomeView } from "@/features/welcome/WelcomeView";
import { currentAccount, requireUser, UnauthorizedError } from "@/server/session";

/** Visitors get the welcome page (the proxy lets "/" through); an account still at "Criar conta" goes back to that step. */
async function visitor(): Promise<boolean> {
  try {
    await requireUser();
    return false;
  } catch (err) {
    if (!(err instanceof UnauthorizedError)) throw err;
    if (err.reason === "terms") redirect("/criar-conta");
    return true;
  }
}

export default async function OverviewPage() {
  if (await visitor()) return <WelcomeView />;
  const today = todayIso();
  const month = monthOf(today);
  const [account, totals, accounts, cards, toPay, toReceive, top, reserve, budget, portfolio] = await Promise.all([
    currentAccount(),
    monthTotals(month),
    listAccounts(),
    cardSummaries(today),
    pendingItems("expense", today),
    pendingItems("income", today),
    // Card purchases count in the month they were made, in "Maiores gastos".
    categoryTotals({ start: firstDay(month), end: lastDay(month), kind: "expense", basis: "purchase" }),
    readReserve(await getQ(), today),
    readBudgetMonth(await getQ(), month),
    // Prices refresh after the answer: the home never waits for the market.
    loadPortfolio({ wait: false }),
  ]);
  const firstName = (account.name ?? "").split(" ")[0];
  return <OverviewView firstName={firstName} month={month} today={today} totals={totals} accounts={accounts} cards={cards} toPay={toPay} toReceive={toReceive} top={top} reserve={reserve} budget={budget} portfolio={portfolio} />;
}
