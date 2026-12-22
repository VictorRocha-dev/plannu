"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, UsersIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchInput } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { cx } from "@/lib/cx";
import type { AdminUser, AdminUserPage } from "@/server/api/admin";
import { bytes, count, dayOfMoment, lastSeen } from "./format";
import { PAGE_SIZE, peopleHref, SORT_KEYS, SORTS, sortedBy, type PeopleQuery, type SortKey } from "./people";
import { PLAN_LABEL, STATUS_LABEL } from "./status";
import { Panel } from "./ui";

const SEARCH_DELAY_MS = 350;

/** "Pessoas": who is on the server and how much they use it (counts and sizes only), with search, sort and pages in the URL. */
export function PeopleSection({ data, query, now }: { data: AdminUserPage; query: PeopleQuery; now: string }) {
  const router = useRouter();
  const [term, setTerm] = useState(query.search);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const today = new Date(now);

  const go = (next: PeopleQuery) => start(() => router.replace(peopleHref(next), { scroll: false }));
  useEffect(() => () => clearTimeout(timer.current), []);
  const search = (value: string) => {
    setTerm(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (value.trim() !== query.search) go({ ...query, search: value.trim(), page: 1 });
    }, SEARCH_DELAY_MS);
  };

  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const first = data.total === 0 ? 0 : (query.page - 1) * PAGE_SIZE + 1;
  const last = Math.min(query.page * PAGE_SIZE, data.total);
  const filtered = query.search !== "";

  return (
    <Panel id="adm-people" title="Pessoas" note="Só números e datas: nunca valores, descrições ou arquivos.">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Buscar por nome ou e-mail" placeholder="Buscar por nome ou e-mail" value={term} onChange={search} className="sm:w-80" />
        <div className="flex items-center gap-2 sm:hidden">
          <Select
            label="Ordenar por"
            variant="filter"
            className="min-w-0 flex-1"
            value={query.sort}
            onChange={(value) => go({ ...query, sort: value as SortKey, order: SORTS[value as SortKey].first, page: 1 })}
            options={SORT_KEYS.map((key) => ({ value: key, label: SORTS[key].label }))}
          />
          <Button size="sm" aria-label={query.order === "asc" ? "Ordem crescente. Inverter" : "Ordem decrescente. Inverter"} icon={query.order === "asc" ? ChevronUpIcon : ChevronDownIcon} onClick={() => go({ ...query, order: query.order === "asc" ? "desc" : "asc", page: 1 })} />
        </div>
        <p className="num text-[13.5px] text-ink-muted sm:ml-auto" aria-live="polite">
          {data.total === 0 ? "Nenhuma pessoa" : `${first}–${last} de ${count(data.total)}`}
        </p>
      </div>

      <div className={cx("mt-4 transition-opacity", pending && "opacity-60")} aria-busy={pending}>
        {data.items.length === 0 ? (
          filtered ? (
            <EmptyState
              compact
              icon={UsersIcon}
              title={`Ninguém encontrado para “${query.search}”`}
              description="Confira a grafia ou busque por parte do e-mail."
              action={<Button size="sm" onClick={() => search("")}>Limpar busca</Button>}
            />
          ) : (
            <EmptyState compact icon={UsersIcon} title="Ainda não há pessoas" description="Quem criar uma conta aparece aqui." />
          )
        ) : (
          <>
            <Table items={data.items} query={query} today={today} />
            <List items={data.items} today={today} />
          </>
        )}
      </div>

      {pages > 1 ? (
        <nav aria-label="Páginas de pessoas" className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <PageLink disabled={query.page <= 1} href={peopleHref({ ...query, page: query.page - 1 })} icon="left">
            Anterior
          </PageLink>
          <span className="num text-[13.5px] text-ink-muted">
            Página {query.page} de {pages}
          </span>
          <PageLink disabled={query.page >= pages} href={peopleHref({ ...query, page: query.page + 1 })} icon="right">
            Próxima
          </PageLink>
        </nav>
      ) : null}
    </Panel>
  );
}

function PageLink({ disabled, href, icon, children }: { disabled: boolean; href: string; icon: "left" | "right"; children: string }) {
  const Glyph = icon === "left" ? ChevronLeftIcon : ChevronRightIcon;
  const inner = (
    <>
      {icon === "left" ? <Glyph aria-hidden="true" className="size-[18px]" /> : null}
      {children}
      {icon === "right" ? <Glyph aria-hidden="true" className="size-[18px]" /> : null}
    </>
  );
  if (disabled) return <span aria-disabled="true" className={buttonClasses("secondary", "sm", "pointer-events-none opacity-50")}>{inner}</span>;
  return (
    <Link href={href} scroll={false} className={buttonClasses("secondary", "sm")}>
      {inner}
    </Link>
  );
}

/** The columns; "Plano e situação" is one column with two ways to sort it. */
const COLUMNS: { keys: SortKey[]; label: string; align?: "right" }[] = [
  { keys: ["nome"], label: "Nome" },
  { keys: ["email"], label: "E-mail" },
  { keys: ["situacao", "plano"], label: "Plano e situação" },
  { keys: ["vencimento"], label: "Vencimento" },
  { keys: ["cadastro"], label: "Cadastro" },
  { keys: ["acesso"], label: "Último acesso" },
  { keys: ["lancamentos"], label: "Lançamentos", align: "right" },
  { keys: ["anexos"], label: "Anexos", align: "right" },
];

function Table({ items, query, today }: { items: AdminUser[]; query: PeopleQuery; today: Date }) {
  return (
    <div className="yv-scroll -mx-1 overflow-x-auto px-1 max-sm:hidden">
      <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr className="text-[13px] text-ink-muted [&>th]:h-11 [&>th]:bg-surface-muted [&>th]:px-2.5 [&>th]:text-left [&>th]:font-medium">
            {COLUMNS.map(({ keys, label, align }, i) => {
              const sorted = keys.includes(query.sort);
              const linkClasses = (on: boolean) => cx("inline-flex items-center gap-1 rounded-md whitespace-nowrap hover:text-ink focus-visible:outline-2 focus-visible:outline-focus", on && "font-semibold text-ink");
              const arrow = (on: boolean) => (on ? query.order === "asc" ? <ChevronUpIcon aria-hidden="true" className="size-3.5" /> : <ChevronDownIcon aria-hidden="true" className="size-3.5" /> : null);
              return (
                <th
                  key={label}
                  scope="col"
                  aria-sort={sorted ? (query.order === "asc" ? "ascending" : "descending") : undefined}
                  className={cx(align === "right" && "text-right!", i === 0 && "rounded-l-xl", i === COLUMNS.length - 1 && "rounded-r-xl")}
                >
                  {keys.length === 1 ? (
                    <Link href={peopleHref(sortedBy(query, keys[0]))} scroll={false} className={linkClasses(sorted)}>
                      {label}
                      {arrow(sorted)}
                    </Link>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-x-1">
                      <Link href={peopleHref(sortedBy(query, "plano"))} scroll={false} aria-label="Ordenar por plano" className={linkClasses(query.sort === "plano")}>
                        Plano{arrow(query.sort === "plano")}
                      </Link>
                      <span aria-hidden="true">e</span>
                      <Link href={peopleHref(sortedBy(query, "situacao"))} scroll={false} aria-label="Ordenar por situação" className={linkClasses(query.sort === "situacao")}>
                        situação{arrow(query.sort === "situacao")}
                      </Link>
                    </span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {items.map((u) => (
            <tr key={u.id} className="transition-colors last:*:border-b-0 hover:bg-surface-muted/70">
              <th scope="row" className="max-w-[170px] truncate border-b border-line px-2.5 py-3 text-left font-semibold text-ink">
                {u.name}
              </th>
              <Cell className="max-w-[185px] truncate text-ink-muted">{u.email}</Cell>
              <Cell>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <StatusTag status={u.status} />
                  {u.plan ? <span className="text-ink-muted">{PLAN_LABEL[u.plan]}</span> : null}
                </span>
              </Cell>
              <Cell className="num">{u.endsAt ? dayOfMoment(u.endsAt) : "—"}</Cell>
              <Cell className="num">{dayOfMoment(u.createdAt)}</Cell>
              <Cell className="num whitespace-nowrap">{lastSeen(u.lastSeenAt, today)}</Cell>
              <Cell className="num text-right">{count(u.transactions)}</Cell>
              <Cell className="num text-right">{bytes(u.attachmentBytes)}</Cell>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Cell = ({ children, className }: { children: React.ReactNode; className?: string }) => <td className={cx("border-b border-line px-2.5 py-3 text-ink", className)}>{children}</td>;

function StatusTag({ status }: { status: AdminUser["status"] }) {
  if (!status) return <Tag>Sem assinatura</Tag>;
  const { label, tone } = STATUS_LABEL[status];
  return <Tag tone={tone}>{label}</Tag>;
}

/** Phones: one card per person, with the same facts. */
function List({ items, today }: { items: AdminUser[]; today: Date }) {
  return (
    <ul className="divide-y divide-line sm:hidden">
      {items.map((u) => (
        <li key={u.id} className="py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{u.name}</p>
              <p className="truncate text-[13px] text-ink-muted">{u.email}</p>
            </div>
            <StatusTag status={u.status} />
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            <Fact label="Plano" value={u.plan ? PLAN_LABEL[u.plan] : "—"} />
            <Fact label="Vencimento" value={u.endsAt ? dayOfMoment(u.endsAt) : "—"} />
            <Fact label="Cadastro" value={dayOfMoment(u.createdAt)} />
            <Fact label="Último acesso" value={lastSeen(u.lastSeenAt, today)} />
            <Fact label="Lançamentos" value={count(u.transactions)} />
            <Fact label="Anexos" value={bytes(u.attachmentBytes)} />
          </dl>
        </li>
      ))}
    </ul>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <dt className="text-ink-muted">{label}</dt>
    <dd className="num truncate font-medium text-ink">{value}</dd>
  </div>
);
