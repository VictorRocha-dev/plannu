import type { ReactNode } from "react";
import { todayIso } from "@/domain/dates";
import { InvestmentsShell } from "@/features/investments/InvestmentsShell";
import { getQ } from "@/server/db";
import { loadPortfolio } from "@/server/portfolio";
import { listAccounts } from "@/server/repo";
import { readReserve } from "@/server/reserve";
import { pageUser } from "@/server/session";

/** Frame of the four sections of Investimentos (Início, Carteira, Buscar, Favoritos) and of the asset pages. */
export default async function InvestmentsLayout({ children }: { children: ReactNode }) {
  await pageUser();
  const q = await getQ();
  const today = todayIso();
  const [portfolio, accounts, reserve] = await Promise.all([loadPortfolio({ wait: false }), listAccounts(), readReserve(q, today)]);
  return (
    <InvestmentsShell portfolio={portfolio} accounts={accounts} reserveIds={reserve?.plan.account_ids ?? []} today={today}>
      {children}
    </InvestmentsShell>
  );
}
