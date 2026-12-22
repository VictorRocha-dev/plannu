"use client";

import { CheckIcon, ChevronDownIcon, ListFilterIcon, MinusIcon, CircleDashedIcon, CircleCheckIcon } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { useRefs } from "@/components/finance/RefsContext";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { Category } from "@/domain/types";
import { cx } from "@/lib/cx";
import { reportHref, type ReportQuery, type StatusKey } from "./query";

/** Categories, accounts and cards, and payment status of the Categorias report. Nothing chosen in a group means all of it. */
export function FilterDialog({ query, open, onClose }: { query: ReportQuery; open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <ListFilterIcon aria-hidden="true" className="size-[22px] text-ink-muted" />
          Filtros
        </span>
      }
    >
      {/* Mounted on open, so the draft always starts from the current filters. */}
      <FilterForm query={query} onClose={onClose} />
    </Dialog>
  );
}

type Family = { parent: Category; children: Category[] };

function familiesOf(categories: Category[]): Family[] {
  const usable = categories.filter((c) => c.kind !== "system");
  const ids = new Set(usable.map((c) => c.id));
  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, "pt-BR");
  return usable
    .filter((c) => !c.parent_id || !ids.has(c.parent_id))
    .sort((a, b) => Number(a.kind === "income") - Number(b.kind === "income") || byName(a, b))
    .map((parent) => ({ parent, children: usable.filter((c) => c.parent_id === parent.id).sort(byName) }));
}

/** A group with everything chosen is the same as no filter, and keeps archived categories and accounts in the report. */
const normalize = <T,>(chosen: T[], all: T[]) => (all.every((v) => chosen.includes(v)) ? [] : chosen);
const sameSet = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((v) => b.includes(v));
const toggle = <T,>(list: T[], values: T[]) => (values.every((v) => list.includes(v)) ? list.filter((v) => !values.includes(v)) : [...new Set([...list, ...values])]);

const STATUSES: StatusKey[] = ["pago", "pendente"];

function FilterForm({ query, onClose }: { query: ReportQuery; onClose: () => void }) {
  const router = useRouter();
  const refs = useRefs();
  const [categories, setCategories] = useState(query.categories);
  const [origins, setOrigins] = useState(query.origins);
  const [statuses, setStatuses] = useState<StatusKey[]>(query.status ? [query.status] : []);
  const [expanded, setExpanded] = useState<string | null>(null);

  const families = familiesOf(refs.categories);
  const allCategories = families.flatMap((f) => [f.parent.id, ...f.children.map((c) => c.id)]);
  const originItems = [
    ...refs.accounts.map((a) => ({ value: `a${a.id}`, name: a.name, kind: "Conta", institution: a.institution })),
    ...refs.cards.map((c) => ({ value: `c${c.id}`, name: c.name.trim(), kind: "Cartão", institution: c.institution })),
  ];
  const allOrigins = originItems.map((o) => o.value);

  const next = {
    categories: normalize(categories, allCategories),
    origins: normalize(origins, allOrigins),
    status: statuses.length === 1 ? statuses[0] : null,
  };
  const changed = !sameSet(next.categories, query.categories) || !sameSet(next.origins, query.origins) || next.status !== query.status;
  const apply = () => {
    router.push(reportHref(query, next), { scroll: false });
    onClose();
  };

  return (
    <div className="space-y-8">
      <FilterGroup
        title="Categorias"
        allSelected={allCategories.every((id) => categories.includes(id))}
        onToggleAll={() => setCategories(toggle(categories, allCategories))}
        action={
          <Button variant="primary" onClick={apply} disabled={!changed}>
            Aplicar seleção
          </Button>
        }
      >
        {families.map(({ parent, children }) => {
          const ids = [parent.id, ...children.map((c) => c.id)];
          const chosen = ids.filter((id) => categories.includes(id)).length;
          const isOpen = expanded === parent.id;
          return [
            <FilterItem
              key={parent.id}
              label={parent.name}
              state={chosen === 0 ? "off" : chosen === ids.length ? "on" : "mixed"}
              onToggle={() => setCategories(toggle(categories, ids))}
              mark={<CategoryMark color={parent.color} icon={parent.icon} size={32} />}
              income={parent.kind === "income"}
              expander={
                children.length ? (
                  <button
                    type="button"
                    aria-label={`Subcategorias de ${parent.name}`}
                    aria-expanded={isOpen}
                    onClick={() => setExpanded(isOpen ? null : parent.id)}
                    className="grid h-8 w-7 shrink-0 place-items-center rounded-md text-ink-subtle hover:bg-surface-muted hover:text-ink max-sm:h-10 max-sm:w-9"
                  >
                    <ChevronDownIcon aria-hidden="true" className={cx("size-[18px] transition-transform", isOpen && "rotate-180")} />
                  </button>
                ) : null
              }
            />,
            isOpen ? (
              <ul key={`${parent.id}-children`} aria-label={`Subcategorias de ${parent.name}`} className="col-span-full grid grid-cols-2 gap-1 rounded-2xl bg-surface-muted p-2 sm:grid-cols-3">
                {[...children, parent].map((c) => (
                  <FilterItem
                    key={c.id}
                    label={c === parent ? `${c.name} (categoria pai)` : c.name}
                    state={categories.includes(c.id) ? "on" : "off"}
                    onToggle={() => setCategories(toggle(categories, [c.id]))}
                    mark={<CategoryMark color={parent.color} icon={parent.icon} size={26} />}
                  />
                ))}
              </ul>
            ) : null,
          ];
        })}
      </FilterGroup>

      <FilterGroup title="Contas e Cartões" allSelected={allOrigins.every((o) => origins.includes(o))} onToggleAll={() => setOrigins(toggle(origins, allOrigins))}>
        {originItems.map((o) => (
          <FilterItem
            key={o.value}
            label={o.name}
            hint={o.kind}
            state={origins.includes(o.value) ? "on" : "off"}
            onToggle={() => setOrigins(toggle(origins, [o.value]))}
            mark={<InstitutionMark institution={o.institution} name={o.name} size={32} />}
          />
        ))}
      </FilterGroup>

      <FilterGroup title="Status do pagamento">
        {STATUSES.map((status) => (
          <FilterItem
            key={status}
            label={status === "pago" ? "Pagos" : "Não-pagos"}
            state={statuses.includes(status) ? "on" : "off"}
            onToggle={() => setStatuses(toggle(statuses, [status]))}
            mark={
              <span aria-hidden="true" className={cx("grid size-8 place-items-center rounded-full text-surface", status === "pago" ? "bg-success" : "bg-danger")}>
                {status === "pago" ? <CircleCheckIcon className="size-[18px]" /> : <CircleDashedIcon className="size-[18px]" />}
              </span>
            }
          />
        ))}
      </FilterGroup>
    </div>
  );
}

function FilterGroup({ title, allSelected, onToggleAll, action, children }: { title: string; allSelected?: boolean; onToggleAll?: () => void; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      {/* The row with the apply button stays in view while the list scrolls. */}
      <div className={cx("mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface", Boolean(action) && "sticky -top-3 z-10 -mt-3 py-2")}>
        <h3 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h3>
        {onToggleAll ? (
          <button type="button" onClick={onToggleAll} className="text-[14px] underline-offset-4 hover:underline font-medium text-accent-text">
            {allSelected ? "limpar seleção" : "selecionar todas"}
          </button>
        ) : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
      <ul className="grid grid-flow-row-dense grid-cols-2 gap-1 sm:grid-cols-3">{children}</ul>
    </section>
  );
}

type ItemState = "on" | "off" | "mixed";

function FilterItem({ label, hint, state, onToggle, mark, income, expander }: { label: string; hint?: string; state: ItemState; onToggle: () => void; mark: ReactNode; income?: boolean; expander?: ReactNode }) {
  return (
    <li className={cx("flex min-w-0 items-center rounded-xl transition-colors", state === "off" ? "hover:bg-surface-muted/60" : "bg-accent-soft")}>
      <button type="button" role="checkbox" aria-checked={state === "mixed" ? "mixed" : state === "on"} onClick={onToggle} title={hint ? `${label} (${hint})` : label} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1 text-left">
        <span className="relative shrink-0">
          {mark}
          {income ? <span aria-hidden="true" className="absolute -top-0.5 -left-0.5 size-2 rounded-full bg-success ring-2 ring-surface" /> : null}
          {state === "off" ? null : (
            <span aria-hidden="true" className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-accent text-on-accent ring-2 ring-surface">
              {state === "on" ? <CheckIcon className="size-2.5" /> : <MinusIcon className="size-2.5" />}
            </span>
          )}
        </span>
        <span className="line-clamp-2 min-w-0 text-[14px] leading-tight break-words text-ink">
          {label}
          {income ? <span className="sr-only"> (receita)</span> : null}
        </span>
      </button>
      {expander}
    </li>
  );
}
