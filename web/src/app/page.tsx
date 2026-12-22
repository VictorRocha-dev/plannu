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
import { readBilling } from "@/server/api/billing";
import { lockedOnSubscription } from "@/features/billing/gate";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withApi } from "@/server/api/page";
import { LandingPage } from "@/features/landing/LandingPage";
import { landingMetadata } from "@/features/landing/metadata";
import { isDemoSession } from "@/server/demo-session";
import { currentAccount, pageFor, requireUser, UnauthorizedError } from "@/server/session";

type Who = "visitor" | "user" | { to: string };

/** Who is asking: nobody (the proxy lets "/" through), an account that must first go through another page (terms, deletion), or someone signed in. */
async function whoIsAsking(): Promise<Who> {
  try {
    await requireUser();
    return "user";
  } catch (err) {
    if (!(err instanceof UnauthorizedError)) throw err;
    return err.reason === "signed-out" ? "visitor" : { to: pageFor(err.reason) };
  }
}

/** Visitors get the landing page, which search engines may index; the home of the signed-in has no such tags. */
export async function generateMetadata(): Promise<Metadata> {
  return (await whoIsAsking()) === "visitor" ? landingMetadata() : {};
}

export default withApi(async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const who = await whoIsAsking();
  if (typeof who === "object") redirect(who.to);
  // An account that never paid goes to its subscription page, not to the guide or the home it cannot change.
  if (who === "user" && lockedOnSubscription(await readBilling().catch(() => null)) && !(await isDemoSession())) redirect("/assinatura");
  if (who === "visitor") return <LandingPage nonce={(await headers()).get("x-nonce") ?? undefined} hero={(await searchParams).hero} />;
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
  // The demo never has the guide (its page sends the demo back here).
  if (offer === "start" && !(await isDemoSession())) redirect("/onboarding");
  const firstName = (account.name ?? "").split(" ")[0];
  return <OverviewView firstName={firstName} resumeGuide={offer === "resume"} month={month} today={today} totals={totals} accounts={accounts} cards={cards} toPay={toPay} toReceive={toReceive} top={top} reserve={reserve} budget={budget} portfolio={portfolio} />;
});
