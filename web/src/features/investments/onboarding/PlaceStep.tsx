import { useId } from "react";
import { NewAccountFields, popularBanks } from "@/components/finance/NewAccountFields";
import { accountOption } from "@/components/finance/options";
import { LandmarkIcon, SquarePlusIcon } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { formatBRL } from "@/domain/money";
import { INVESTMENTS_NAME, type Draft, type Setup } from "./draft";

const BANKS = popularBanks(["xp", "nubank", "itau", "btgpactual", "rico", "intermedium", "bb", "bradesco", "santander", "c6bank", "binance"]);

type Props = { draft: Draft; setup: Setup; onChange: (patch: Partial<Draft>) => void };

/** A new account (the usual answer), or one the person already uses in the app. The reserve's are not offered. */
export function PlaceStep({ draft, setup, onChange }: Props) {
  const name = useId();
  const { others } = setup;
  const othersText = others.length
    ? "Para investimentos que ficam numa conta que você já usa no app."
    : setup.reserveHidden
      ? "As contas da reserva ficam de fora, para o mesmo dinheiro não contar duas vezes."
      : "Você ainda não tem outras contas no app.";
  const current = setup.investmentIds.length > 0;
  const fresh = (
    <ChoiceCard
      key="new"
      name={name}
      icon={SquarePlusIcon}
      title={current ? "Criar outra conta para investimentos" : "Criar uma conta para investimentos"}
      description={current ? "Só se você também investe em outro lugar." : "Como a da corretora ou do banco onde você investe."}
      tag={current ? undefined : "Recomendado"}
      checked={draft.place === "new"}
      onSelect={() => onChange({ place: "new" })}
    >
      <NewAccountFields account={draft.account} onChange={(account) => onChange({ account })} banks={BANKS} purpose={INVESTMENTS_NAME} hint="Fica fora do Saldo Geral, para você não contar com esse dinheiro no dia a dia." />
    </ChoiceCard>
  );
  const existing = (
    <ChoiceCard
      key="existing"
      name={name}
      icon={LandmarkIcon}
      title={current ? "Usar a conta de investimentos que já tenho" : "Usar uma conta que já tenho"}
      description={current ? "O que você adicionar agora entra junto com o que já está lá." : othersText}
      tag={current ? "Recomendado" : undefined}
      disabled={!others.length}
      checked={draft.place === "existing"}
      onSelect={() => onChange({ place: "existing" })}
    >
      <Select
        label="Qual conta"
        options={others.map((a) => ({ ...accountOption(a), description: setup.investmentIds.includes(a.id) ? "Já tem seus investimentos" : formatBRL(a.balance_cents) }))}
        value={draft.existingId ? `a${draft.existingId}` : ""}
        onChange={(v) => onChange({ existingId: Number(v.slice(1)) })}
        placeholder="Escolha a conta"
      />
    </ChoiceCard>
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="sr-only">Onde ficam seus investimentos</legend>
      {current ? [existing, fresh] : [fresh, existing]}
    </fieldset>
  );
}
