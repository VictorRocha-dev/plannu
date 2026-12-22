import { OverviewView } from "@/features/overview/OverviewView";
import { firstDay, lastDay, monthOf, todayIso } from "@/domain/dates";
import { readBudgetMonth } from "@/server/api/budget";
import { loadPortfolio } from "@/server/api/investments";
import { cardSummaries, pendingItems } from "@/server/api/invoices";
import { categoryTotals, monthTotals } from "@/server/api/overview";
import { listAccounts } from "@/server/api/accounts";
import { listCategories } from "@/server/api/catalog";
import { readOnboarding } from "@/server/api/preferences";
import { guideOffer } from "@/domain/onboarding";
import { readReserve } from "@/server/api/reserve";
import { redirect } from "next/navigation";
import { withApi } from "@/server/api/page";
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

export default withApi(async function OverviewPage() {
  if (await visitor()) return <WelcomeView />;
  const today = todayIso();
  const month = monthOf(today);
  const [account, totals, accounts, cards, toPay, toReceive, top, reserve, budget, portfolio, guide, categories] = await Promise.all([
    currentAccount(),
    monthTotals(month),
    listAccounts(),
    cardSummaries(today),
    pendingItems("expense", today),
    pendingItems("income", today),
    // Card purchases count in the month they were made, in "Maiores gastos".
    categoryTotals({ start: firstDay(month), end: lastDay(month), kind: "expense", basis: "purchase" }),
    readReserve(),
    readBudgetMonth(month),
    // Prices refresh after the answer: the home never waits for the market.
    loadPortfolio({ wait: false }),
    readOnboarding(),
    listCategories(),
  ]);
  // Someone who has just created the account goes to the guide; whoever left it for later gets a line to come back.
  const offer = guideOffer(guide, { accounts: accounts.length, cards: cards.length, categories: categories.filter((c) => !c.system_key).length });
  if (offer === "start") redirect("/comecar");
  const firstName = (account.name ?? "").split(" ")[0];
  return <OverviewView firstName={firstName} resumeGuide={offer === "resume"} month={month} today={today} totals={totals} accounts={accounts} cards={cards} toPay={toPay} toReceive={toReceive} top={top} reserve={reserve} budget={budget} portfolio={portfolio} />;
});
