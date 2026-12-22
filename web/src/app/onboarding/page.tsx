import type { Metadata } from "next";
import { Logo } from "@/components/brand/Logo";
import { OnboardingFlow } from "@/features/onboarding/OnboardingFlow";
import { listAccounts, listCards } from "@/server/api/accounts";
import { listCategories, listTags } from "@/server/api/catalog";
import { withApi } from "@/server/api/page";
import { leaveIfDemo } from "@/server/demo-session";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Primeiros passos" };

/** The guide of the first use, a page of its own: no app menu to click by accident. Anyone can open it again; what was made shows up already done. */
export default withApi(async function OnboardingPage() {
  await leaveIfDemo();
  await pageUser();
  const [accounts, cards, categories, tags] = await Promise.all([listAccounts(), listCards(), listCategories(), listTags()]);
  return (
    <div className="min-h-dvh bg-page">
      <header className="flex justify-center bg-nav px-5 py-3.5 text-nav-text">
        <Logo height={46} />
      </header>
      <main>
        <OnboardingFlow existing={{ accounts, cards, categories, tags }} />
      </main>
    </div>
  );
});
