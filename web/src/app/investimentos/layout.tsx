import type { ReactNode } from "react";
import { todayIso } from "@/domain/dates";
import { InvestmentsShell } from "@/features/investments/InvestmentsShell";
import { listAccounts } from "@/server/api/accounts";
import { loadPortfolio } from "@/server/api/investments";
import { withApi } from "@/server/api/page";
import { readReserve } from "@/server/api/reserve";
import { pageUser } from "@/server/session";

/** Frame of the four sections of Investimentos (Início, Carteira, Buscar, Favoritos) and of the asset pages. */
export default withApi(async function InvestmentsLayout({ children }: { children: ReactNode }) {
  await pageUser();
  const today = todayIso();
  const [portfolio, accounts, reserve] = await Promise.all([loadPortfolio({ wait: false }), listAccounts(), readReserve()]);
  return (
    <InvestmentsShell portfolio={portfolio} accounts={accounts} reserveIds={reserve?.plan.account_ids ?? []} today={today}>
      {children}
    </InvestmentsShell>
  );
});
