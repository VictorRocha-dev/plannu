import type { Metadata } from "next";
import { OnboardingFlow } from "@/features/onboarding/OnboardingFlow";
import { listAccounts, listCards } from "@/server/api/accounts";
import { listCategories, listTags } from "@/server/api/catalog";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Primeiros passos" };

/** The guide of the first use. Anyone can open it again; what was made before shows up already done. */
export default withApi(async function GuidePage() {
  await pageUser();
  const [accounts, cards, categories, tags] = await Promise.all([listAccounts(), listCards(), listCategories(), listTags()]);
  return <OnboardingFlow existing={{ accounts, cards, categories, tags }} />;
});
