"use client";

import { CirclePlusIcon } from "@/components/icons";
import { useState } from "react";
import { ArchivedSection, RegistryPanel, RegistryRow } from "@/components/common/Registry";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { Button } from "@/components/ui/Button";
import { formatBRL } from "@/domain/money";
import type { Card } from "@/domain/types";
import { CardDialog } from "./CardDialog";

export function CardsView({ cards, openNew }: { cards: Card[]; openNew: boolean }) {
  const [adding, setAdding] = useState(openNew);
  const active = cards.filter((c) => !c.archived);
  const archived = cards.filter((c) => c.archived);
  const row = (c: Card) => (
    <RegistryRow
      key={c.id}
      archived={Boolean(c.archived)}
      href={`/cartoes/${c.id}/detalhes`}
      mark={<InstitutionMark shape="square" institution={c.institution} color={c.color} name={c.name} size={c.archived ? 36 : 44} />}
      name={c.name.trim()}
      detail={
        <>
          <span className="max-sm:hidden">Cartão manual · vence dia {c.due_day}</span>
          <span className="sm:hidden">Vence dia {c.due_day}</span>
        </>
      }
      valueLabel="Limite"
      value={formatBRL(c.limit_cents)}
    />
  );
  return (
    <RegistryPanel
      title="Cartões de crédito"
      action={
        <Button variant="soft" icon={CirclePlusIcon} onClick={() => setAdding(true)}>
          <span>
            Adicionar<span className="max-sm:sr-only"> cartão</span>
          </span>
        </Button>
      }
    >
      {active.length ? <ul>{active.map(row)}</ul> : <p className="mx-auto max-w-sm py-14 text-center text-[15px] text-pretty text-ink-muted">Nenhum cartão ativo. Use o botão Adicionar cartão para incluir o primeiro.</p>}
      {archived.length ? <ArchivedSection title="Cartões arquivados">{archived.map(row)}</ArchivedSection> : null}
      <CardDialog open={adding} onClose={() => setAdding(false)} />
    </RegistryPanel>
  );
}
