"use client";

import { CircleCheckIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { categoryOptions, placeOptions } from "@/components/finance/options";
import { useRefs } from "@/components/finance/RefsContext";
import { canHavePlace, placeFromValue } from "@/components/finance/transaction-form/budget-place";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { bulkTransactionsAction } from "@/server/api/transactions-actions";

export type Selection = { active: boolean; ids: Set<string>; toggleMode: () => void; toggle: (id: string) => void; set: (ids: string[]) => void; stop: () => void };

/** State of the "Selecionar" mode. */
export function useSelection(): Selection {
  const [active, setActive] = useState(false);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const stop = () => {
    setActive(false);
    setIds(new Set());
  };
  return {
    active,
    ids,
    stop,
    toggleMode: () => (active ? stop() : setActive(true)),
    set: (next) => setIds(new Set(next)),
    toggle: (id) =>
      setIds((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };
}

export function SelectButton({ selection, onStart }: { selection: Selection; onStart?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        if (!selection.active) onStart?.();
        selection.toggleMode();
      }}
      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-2 max-[420px]:w-10 max-[420px]:border max-[420px]:border-line text-[14.5px] font-semibold text-ink transition-colors hover:bg-surface-muted max-sm:h-10 sm:px-3"
    >
      <CircleCheckIcon aria-hidden="true" className="size-4 text-accent-text max-[420px]:size-5" />
      <span className="max-[420px]:sr-only">{selection.active ? "Cancelar" : "Selecionar"}</span>
    </button>
  );
}

/** Actions over the selected rows. Card items have no paid state, so the bill screen hides those two (`payable`). `placing` leaves only the choice of a part, for the expenses that have none. */
export function BulkBar({ selection, rows, payable = true, placing = false }: { selection: Selection; rows: Transaction[]; payable?: boolean; placing?: boolean }) {
  const { categories, budget } = useRefs();
  const [dialog, setDialog] = useState<"category" | "budget" | "delete" | null>(null);
  const [category, setCategory] = useState("");
  const [place, setPlace] = useState("");
  const [pending, start] = useTransition();
  if (!selection.active) return null;
  // A filter may have hidden rows picked before: only what is on screen is touched.
  const picked = rows.filter((r) => selection.ids.has(r.id));
  const ids = picked.map((r) => r.id);
  const expenses = picked.filter(canHavePlace).map((r) => r.id);
  const count = `${ids.length} ${ids.length === 1 ? "lançamento selecionado" : "lançamentos selecionados"}`;

  const run = (op: Parameters<typeof bulkTransactionsAction>[1], target = ids) =>
    start(async () => {
      const r = await bulkTransactionsAction(target, op);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      const verb = op === "delete" ? "excluído" : "atualizado";
      notify.success(r.data === 1 ? `1 lançamento ${verb}.` : `${r.data} lançamentos ${verb}s.`);
      setDialog(null);
      selection.stop();
    });

  return (
    <div className="sticky top-2 z-10 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface-raised px-4 py-2.5 text-[14.5px] shadow-popover print:hidden">
      <span aria-live="polite" className="font-semibold text-ink">
        {count}
      </span>
      <button type="button" className="font-semibold text-accent-text hover:underline max-sm:min-h-11" onClick={() => selection.set(rows.map((r) => r.id))}>
        Selecionar todos
      </button>
      <span className={cx("flex flex-wrap gap-2 sm:ml-auto", placing && "max-sm:grid max-sm:w-full")}>
        {budget ? (
          <Button
            size={placing ? "md" : "sm"}
            variant={placing ? "primary" : "secondary"}
            disabled={!expenses.length || pending}
            onClick={() => {
              setPlace("");
              setDialog("budget");
            }}
          >
            Colocar no orçamento
          </Button>
        ) : null}
        {payable && !placing ? (
          <>
            <Button size="sm" disabled={!ids.length || pending} onClick={() => run("paid")}>
              Marcar como pago
            </Button>
            <Button size="sm" disabled={!ids.length || pending} onClick={() => run("unpaid")}>
              Marcar como não pago
            </Button>
          </>
        ) : null}
        {placing ? null : (
          <>
            <Button size="sm" disabled={!ids.length || pending} onClick={() => setDialog("category")}>
              Alterar categoria
            </Button>
            <Button size="sm" variant="dangerSoft" disabled={!ids.length || pending} onClick={() => setDialog("delete")}>
              Excluir
            </Button>
          </>
        )}
      </span>

      <Dialog writes
        open={dialog === "category"}
        onClose={() => setDialog(null)}
        title="Alterar categoria"
        description={`${count}.`}
        size="sm"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!category} loading={pending} onClick={() => run({ category_id: category })}>
              Aplicar
            </Button>
          </>
        }
      >
        <Select label="Nova categoria" options={[...categoryOptions(categories, "expense"), ...categoryOptions(categories, "income")]} value={category} onChange={setCategory} search />
      </Dialog>
      <Dialog writes
        open={dialog === "budget"}
        onClose={() => setDialog(null)}
        title="Colocar no orçamento"
        description={expenses.length === 1 ? "1 gasto." : `${expenses.length} gastos.`}
        size="sm"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!place} loading={pending} onClick={() => run({ budget: placeFromValue(place) }, expenses)}>
              Aplicar
            </Button>
          </>
        }
      >
        <Select label="Parte" options={placeOptions(budget?.parts ?? [], !placing)} value={place} onChange={setPlace} placeholder="Escolher parte" />
      </Dialog>
      <Dialog writes
        open={dialog === "delete"}
        alert
        onClose={() => setDialog(null)}
        title={ids.length === 1 ? "Excluir 1 lançamento?" : `Excluir ${ids.length} lançamentos?`}
        description="Só os itens selecionados são excluídos. As outras ocorrências das repetições continuam."
        size="sm"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="danger" loading={pending} onClick={() => run("delete")}>
              Excluir
            </Button>
          </>
        }
      />
    </div>
  );
}
