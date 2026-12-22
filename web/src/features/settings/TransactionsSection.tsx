"use client";

import { useOptimistic, useTransition } from "react";
import { ReceiptTextIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/ui/Toaster";
import type { ListOrder, Preferences } from "@/server/api/preferences";
import { savePreferencesAction } from "@/server/api/preferences-actions";
import { Section } from "./Section";

/** How Lançamentos is listed. Each choice is saved as it is made. */
export function TransactionsSection({ saved }: { saved: Preferences }) {
  const [preferences, setPreferences] = useOptimistic(saved);
  const [, start] = useTransition();

  const change = (patch: Partial<Preferences>) =>
    start(async () => {
      const next = { ...preferences, ...patch };
      setPreferences(next);
      const r = await savePreferencesAction(next);
      if (r.ok) notify.success("Preferência salva.");
      else notify.error(r.error);
    });

  return (
    <Section title="Lançamentos" description="Como a lista aparece para você" icon={ReceiptTextIcon}>
      <div className="divide-y divide-line">
        <div className="pb-6">
          <p className="mb-3 text-[15px] font-medium text-ink">O que aparece primeiro</p>
          <SegmentedControl<ListOrder>
            label="O que aparece primeiro"
            fullWidth
            value={preferences.transactionsOrder}
            onChange={(transactionsOrder) => change({ transactionsOrder })}
            options={[
              { value: "desc", label: "Mais recentes" },
              { value: "asc", label: "Mais antigos" },
            ]}
          />
        </div>
        <div className="pt-6">
          <Switch label="Saldo no fim de cada dia" description="Mostra quanto havia nas contas depois dos lançamentos do dia." checked={preferences.dailyBalance} onChange={(dailyBalance) => change({ dailyBalance })} />
        </div>
      </div>
    </Section>
  );
}
