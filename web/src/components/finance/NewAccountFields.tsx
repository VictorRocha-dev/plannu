import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { InstitutionPicker, type MarkValue } from "@/components/finance/InstitutionPicker";
import { LayoutGridIcon } from "@/components/icons";
import { TextField } from "@/components/ui/Field";
import { findInstitution, type Institution } from "@/config/institutions";
import { cx } from "@/lib/cx";

/** A new account being filled in. */
export type NewAccountDraft = {
  institution: string | null;
  color: string | null;
  name: string;
  /** The user typed a name, so it no longer follows the bank. */
  named: boolean;
  /** "Outro": the bank comes from the full list. */
  other: boolean;
};

/** "Itaú - Reserva de emergência". Custom icons and no bank leave only the purpose. */
function accountName(institution: string | null, purpose: string) {
  const bank = findInstitution(institution);
  return bank ? `${bank.name} - ${purpose}` : purpose;
}

/** The banks shown first, by their ids in the full list. */
export const popularBanks = (ids: string[]): Institution[] => ids.flatMap((id) => findInstitution(id) ?? []);

const tileClasses = (active: boolean) =>
  cx(
    "flex h-full w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center text-[13px] leading-4 transition-colors",
    active ? "border-accent font-semibold text-ink ring-3 ring-accent/10" : "border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink",
  );

type Props<T extends NewAccountDraft> = { account: T; onChange: (account: T) => void; banks: Institution[]; /** Part of the suggested name after the bank. */ purpose: string; hint: string };

/** Bank and name of an account to open. The name follows the bank until the user types one. */
export function NewAccountFields<T extends NewAccountDraft>({ account, onChange, banks, purpose, hint }: Props<T>) {
  const pick = (mark: MarkValue, other: boolean) => onChange({ ...account, ...mark, other, name: account.named ? account.name : accountName(mark.institution, purpose) });
  return (
    <>
      <div role="group" aria-label="Banco da conta">
        <p aria-hidden="true" className="mb-1.5 text-[14px] font-medium text-ink">
          Em qual banco?
        </p>
        <ul className="grid grid-cols-4 gap-1 sm:grid-cols-6">
          {banks.map((bank) => {
            const active = !account.other && account.institution === bank.id;
            return (
              <li key={bank.id}>
                <button type="button" aria-pressed={active} onClick={() => pick({ institution: bank.id, color: null }, false)} className={tileClasses(active)}>
                  <InstitutionMark institution={bank.id} name={bank.name} size={40} />
                  {bank.name}
                </button>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-pressed={account.other}
              onClick={() => {
                if (!account.other) pick({ institution: null, color: null }, true);
              }}
              className={tileClasses(account.other)}
            >
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-text">
                <LayoutGridIcon className="size-5" />
              </span>
              Outro
            </button>
          </li>
        </ul>
        {account.other ? (
          <div className="yv-rise mt-2">
            <InstitutionPicker kind="account" name={account.name} value={{ institution: account.institution, color: account.color }} onChange={(mark) => pick(mark, true)} />
          </div>
        ) : null}
      </div>
      <TextField
        label="Nome da conta"
        value={account.name}
        autoComplete="off"
        onChange={(e) => onChange({ ...account, name: e.target.value, named: true })}
        error={account.name.trim() ? null : "Informe o nome da conta."}
        hint={hint}
      />
    </>
  );
}
