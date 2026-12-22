import { useId } from "react";
import { NewAccountFields, popularBanks } from "@/components/finance/NewAccountFields";
import { BanknoteIcon, LandmarkIcon, PiggyBankIcon } from "@/components/icons";
import { MoneyField } from "@/components/ui/MoneyField";
import { AccountChecklist } from "../AccountChecklist";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { RESERVE_NAME, type AccountDraft, type StepProps } from "./draft";

const POPULAR = popularBanks(["nubank", "itau", "intermedium", "bradesco", "santander", "caixa", "bb", "c6bank", "mercadopago", "picpay"]);

/** A new account, the ones already in the app, or money the app does not follow. */
export function PlaceStep({ draft, setup, onChange }: StepProps) {
  const name = useId();
  const linked = setup.choices.filter((a) => setup.linkedIds.includes(a.id));
  const setIds = (accountIds: number[]) => onChange({ accountIds });
  const setExtra = (extra: number | null) => onChange({ extra });
  const keptExtra = setup.keepsExtra ? <MoneyField label="Guardado fora do app" value={draft.extra} onChange={setExtra} hint="Continua somando na reserva, junto com as contas." /> : null;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="sr-only">Onde o dinheiro vai ficar</legend>
      <ChoiceCard
        name={name}
        icon={PiggyBankIcon}
        title="Criar uma conta só para a reserva"
        description="Não se mistura com o dinheiro do dia a dia. Pode ser uma caixinha ou um cofrinho no mesmo banco."
        tag="Recomendado"
        checked={draft.place === "new"}
        onSelect={() => onChange({ place: "new" })}
      >
        <NewAccount account={draft.account} onChange={(account) => onChange({ account })} />
        {linked.length ? <AccountChecklist label="Contas que continuam na reserva" accounts={linked} value={draft.accountIds} onChange={setIds} /> : null}
        {keptExtra}
      </ChoiceCard>
      <ChoiceCard
        name={name}
        icon={LandmarkIcon}
        title="Usar uma conta que já tenho"
        description={setup.choices.length ? "Todo o saldo das contas marcadas conta como reserva." : "Você ainda não tem contas no app."}
        disabled={!setup.choices.length}
        checked={draft.place === "existing"}
        onSelect={() => onChange({ place: "existing" })}
      >
        <AccountChecklist label="Contas da reserva" accounts={setup.choices} value={draft.accountIds} onChange={setIds} />
        {keptExtra}
      </ChoiceCard>
      <ChoiceCard name={name} icon={BanknoteIcon} title="Guardo fora do app" description="Você informa só o valor e atualiza quando quiser." checked={draft.place === "outside"} onSelect={() => onChange({ place: "outside" })}>
        <MoneyField label="Quanto você já tem guardado" value={draft.extra} onChange={setExtra} hint="Se ainda não tem nada, deixe em branco." />
      </ChoiceCard>
    </fieldset>
  );
}

/** Bank and name of the new account. */
function NewAccount({ account, onChange }: { account: AccountDraft; onChange: (account: AccountDraft) => void }) {
  return <NewAccountFields account={account} onChange={onChange} banks={POPULAR} purpose={RESERVE_NAME} hint="Ela fica fora do Saldo Geral, para você não contar com esse dinheiro no dia a dia." />;
}
