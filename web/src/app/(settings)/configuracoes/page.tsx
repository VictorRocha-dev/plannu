import type { Metadata } from "next";
import { SettingsView } from "@/features/settings/SettingsView";
import { readBilling, showsPlan } from "@/server/api/billing";
import { readBudget } from "@/server/api/budget";
import { withApi } from "@/server/api/page";
import { readPreferences } from "@/server/api/preferences";
import { dataStats } from "@/server/api/stats";
import { listStatementBatches } from "@/server/api/statement-imports";
import { authBypassed } from "@/server/auth-mode";
import { currentAccount, pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Configurações" };

export default withApi(async function SettingsPage() {
  await pageUser();
  const [preferences, budget, stats, imports, account, billing] = await Promise.all([readPreferences(), readBudget(), dataStats(), listStatementBatches(), currentAccount(), readBilling().then(showsPlan, () => true)]);
  const user = authBypassed() ? null : { name: account.name ?? account.email, email: account.email, image: account.image };
  return <SettingsView user={user} preferences={preferences} budgetCents={budget?.total_cents ?? null} stats={stats} imports={imports} billing={billing} />;
});
