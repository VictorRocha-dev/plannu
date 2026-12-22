import { UsersIcon } from "@/components/icons";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatBRL } from "@/domain/money";
import type { SubscriptionSummary } from "@/server/api/admin";
import { count } from "./format";
import { NewAccountsChart } from "./NewAccountsChart";
import { Panel, Stat } from "./ui";

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** "Assinaturas": accounts by status, what the paying ones are worth and who is coming in. */
export function SubscriptionsSection({ summary }: { summary: SubscriptionSummary }) {
  const { byStatus: by, expectedMonthlyCents, periodsEndingInSevenDays, newAccounts } = summary;
  const accounts = Object.values(by).reduce((sum, n) => sum + n, 0);
  const recent = newAccounts.reduce((sum, d) => sum + d.accounts, 0);

  if (accounts === 0) {
    return (
      <Panel id="adm-subscriptions" title="Assinaturas">
        <EmptyState icon={UsersIcon} title="Ainda não há contas" description="Quando as primeiras pessoas se cadastrarem, os números aparecem aqui." />
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Panel id="adm-subscriptions" title="Assinaturas" note={`${plural(accounts, "conta", "contas")} no total`}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label="Sem assinatura" value={count(by.none)} hint="Criaram a conta e ainda não pagaram" />
          <Stat label="Ativas" value={count(by.active)} />
          <Stat label="Atrasadas" value={count(by.past_due)} />
          <Stat label="Canceladas" value={count(by.canceled)} />
          <Stat label="Cortesia" value={count(by.comp)} />
          <Stat label="Expiradas" value={count(by.expired)} hint="Sem acesso pago" />
        </dl>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Stat tone="accent" label="Receita mensal prevista" value={formatBRL(expectedMonthlyCents)} hint="Só das assinaturas ativas" />
          <Stat label="Vencem em 7 dias" value={count(periodsEndingInSevenDays)} hint={periodsEndingInSevenDays === 0 ? "Nenhum período pago perto do fim" : "Períodos pagos que terminam esta semana"} />
        </dl>
      </Panel>

      <Panel id="adm-new-accounts" title="Novas contas por dia" note={`${plural(recent, "conta nova", "contas novas")} nos últimos 30 dias`}>
        {recent === 0 ? <EmptyState compact icon={UsersIcon} title="Nenhuma conta nova nos últimos 30 dias" description="O gráfico volta quando alguém se cadastrar." /> : <NewAccountsChart days={newAccounts} />}
      </Panel>
    </div>
  );
}
