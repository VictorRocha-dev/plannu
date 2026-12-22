import Link from "next/link";
import { detailLinkClasses } from "@/components/common/Registry";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { labelClasses } from "@/components/ui/fieldStyles";
import { CheckMark } from "@/components/ui/Marks";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";

export type AccountChoice = Pick<Account, "id" | "name" | "institution" | "color" | "balance_cents">;

/** Accounts that hold the reserve, one checkbox each. */
export function AccountChecklist({ label, accounts, value, onChange }: { label: string; accounts: AccountChoice[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className={cx(labelClasses, "mb-2")}>{label}</legend>
      {accounts.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface-muted">
          {accounts.map((a) => {
            const checked = value.includes(a.id);
            return (
              <li key={a.id}>
                <label className="relative flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-line/50 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-focus">
                  <input type="checkbox" className="sr-only" checked={checked} onChange={() => onChange(checked ? value.filter((id) => id !== a.id) : [...value, a.id])} />
                  <CheckMark checked={checked} />
                  <InstitutionMark institution={a.institution} color={a.color} name={a.name} size={36} />
                  <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink">{a.name}</span>
                  <span className="num text-[14px] whitespace-nowrap text-ink-muted">{formatBRL(a.balance_cents)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[14px] text-ink-muted">
          Você ainda não tem contas.{" "}
          <Link href="/contas" className={detailLinkClasses}>
            Criar uma conta
          </Link>
        </p>
      )}
    </fieldset>
  );
}
