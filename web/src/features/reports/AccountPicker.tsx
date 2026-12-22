import { ChevronRightIcon } from "@/components/icons";
import Link from "next/link";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { reportHref, type ReportQuery } from "./query";
import { reportTitleClasses } from "./styles";

export function AccountPicker({ query, accounts }: { query: ReportQuery; accounts: Account[] }) {
  return (
    <>
      <h2 className={reportTitleClasses}>Escolha uma conta</h2>
      <p className="mt-1 text-[15px] text-ink-muted">Veja entradas, saídas e evolução do saldo no período selecionado.</p>
      {accounts.length === 0 ? <p className="mt-8 text-[15px] text-ink-muted">Nenhuma conta ativa.</p> : null}
      <ul className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {accounts.map((account) => (
          <li key={account.id} className="min-w-0">
            <Link href={reportHref(query, { account: account.id })} scroll={false} className="group flex items-center gap-4 rounded-2xl border border-line p-5 max-sm:gap-3 max-sm:p-4 transition-colors hover:border-line-strong hover:bg-surface-muted">
              <InstitutionMark institution={account.institution} color={account.color} name={account.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold text-ink">{account.name}</span>
                <span className="num mt-0.5 block truncate text-[14px] text-ink-muted">Saldo atual {formatBRL(account.balance_cents)}</span>
              </span>
              <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
