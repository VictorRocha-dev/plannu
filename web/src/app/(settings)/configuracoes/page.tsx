import type { Metadata } from "next";
import { SettingsView, type DataStats } from "@/features/settings/SettingsView";
import { readBudget } from "@/server/budget";
import { getQ } from "@/server/db";
import { listStatementBatches } from "@/server/import/statements";
import { readPreferences } from "@/server/preferences";
import { authBypassed } from "@/server/auth-mode";
import { currentAccount, pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  await pageUser();
  const q = await getQ();
  const [preferences, budget, stats, imports] = await Promise.all([
    readPreferences(q),
    readBudget(q),
    q.get<DataStats>(
      `SELECT (SELECT count(*) FROM transactions) AS transactions, (SELECT count(*) FROM accounts) AS accounts, (SELECT count(*) FROM cards) AS cards,
         (SELECT count(*) FROM categories WHERE kind <> 'system') AS categories, (SELECT count(*) FROM tags) AS tags, (SELECT min(date) FROM transactions) AS first`,
    ),
    listStatementBatches(q),
  ]);
  const account = await currentAccount();
  const user = authBypassed() ? null : { name: account.name ?? account.email, email: account.email, image: account.image };
  return <SettingsView user={user} preferences={preferences} budgetCents={budget?.total_cents ?? null} stats={stats!} imports={imports} />;
}
