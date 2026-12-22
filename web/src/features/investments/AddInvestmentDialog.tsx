import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { DetailList, DetailSelect } from "@/components/finance/MoveFields";
import { accountOption } from "@/components/finance/options";
import { HistoryIcon, WalletIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select, type SelectOption } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import { findInstitution } from "@/config/institutions";
import type { IsoDate } from "@/domain/dates";
import type { AssetClass } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { createInvestmentAction } from "@/server/api/investments-actions";
import type { Portfolio } from "@/server/api/investments";
import type { MarketAsset } from "@/server/api/market-types";
import { CLASS_INFO, CLASS_ORDER } from "./classes";
import { entryInput, entryMove, entryReady, entryTitle, entryTotal, newEntry, patchEntry, suggestedSide, type Entry } from "./entry";
import { EntryFields } from "./EntryFields";
import { sideFrom, sideNote, sideValue, spareOf } from "./moves";

export type AddPrefill = { assetClass: AssetClass; asset?: MarketAsset | null };

type Props = {
  prefill: AddPrefill | null;
  portfolio: Portfolio;
  /** Active accounts, where the money can come from. */
  accounts: Account[];
  today: IsoDate;
  onClose: () => void;
};

const plain = (label: string, Icon: typeof WalletIcon): Omit<SelectOption, "value"> => ({
  label,
  leading: (
    <span className="grid size-6 place-items-center rounded-full bg-surface text-ink-muted">
      <Icon className="size-4" />
    </span>
  ),
});

/** "Novo investimento": the kind, the asset from the market list, how much and when, and where the money came from. */
export function AddInvestmentDialog({ prefill, portfolio, accounts, today, onClose }: Props) {
  const linked = portfolio.accounts.filter((a) => !a.archived);
  const [accountId, setAccountId] = useState<string | null>(linked[0]?.id ?? null);
  const account = linked.find((a) => a.id === accountId) ?? null;
  const bank = findInstitution(account?.institution)?.name ?? null;
  const [entry, setEntry] = useState<Entry | null>(() => (prefill ? newEntry(prefill.assetClass, today, bank, { asset: prefill.asset ?? null }) : null));
  const [side, setSide] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const formId = useId();
  const firstRef = useRef<HTMLInputElement>(null);

  const total = entry ? entryTotal(entry) : 0;
  const spare = accountId !== null ? spareOf(portfolio, accountId) : 0;
  const others = accounts.filter((a) => a.id !== accountId);
  const auto = accountId !== null && entry ? sideValue(suggestedSide({ date: entry.date, today, total, spare, accounts, accountId })) : "before";
  const options: SelectOption[] = [
    ...(account ? [{ value: "here", ...plain(account.name, WalletIcon) }] : []),
    ...others.map((a) => ({ ...accountOption(a), description: undefined })),
    { value: "before", ...plain("Investido antes do Plannu", HistoryIcon) },
  ];
  const chosen = side !== null && options.some((o) => o.value === side) ? side : auto;
  const money = sideFrom(chosen);
  const target = money.type === "account" ? (accounts.find((a) => a.id === money.id)?.name ?? "a conta") : (account?.name ?? "a conta");
  const ready = entry !== null && accountId !== null && entryReady(entry, today);

  const pick = (assetClass: AssetClass) => {
    if (entry?.class === assetClass) return;
    setError(null);
    setEntry(newEntry(assetClass, today, bank));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !ready || !entry || accountId === null) return;
    busy.current = true;
    primeFeedback();
    start(async () => {
      setError(null);
      const r = await createInvestmentAction(entryInput(entry, accountId), entryMove(entry, money)).catch(() => ({ ok: false as const, error: "Não foi possível salvar. Confira a conexão e tente de novo." }));
      busy.current = false;
      if (!r.ok) return setError(r.error);
      playFeedback("created");
      notify.success(`${entryTitle(entry)} está na sua carteira.`);
      onClose();
    });
  };

  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Dialog writes
      open
      onClose={close}
      size="lg"
      title="Novo investimento"
      description="Registre o que você já comprou. Nada é comprado ou vendido por aqui."
      footer={
        <>
          {error ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button onClick={close} disabled={pending} className="max-sm:flex-1">
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending} disabled={!ready} className="num max-sm:flex-1">
            {total > 0 ? `Salvar ${formatBRL(total)}` : "Salvar"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[14px] font-medium text-ink">Tipo</legend>
          <div className="flex flex-wrap gap-2">
            {CLASS_ORDER.map((c) => {
              const active = entry?.class === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pick(c)}
                  className={cx(
                    "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus max-sm:h-10",
                    active ? "border-accent bg-accent-soft text-accent-text" : "border-line text-ink hover:border-line-strong",
                  )}
                >
                  <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: `#${CLASS_INFO[c].color}` }} />
                  {CLASS_INFO[c].title}
                </button>
              );
            })}
          </div>
        </fieldset>

        {linked.length > 1 ? (
          <Select
            label="Conta de investimentos"
            options={linked.map((a) => accountOption(a))}
            value={accountId ? `a${accountId}` : ""}
            onChange={(v) => {
              const id = v.slice(1);
              setAccountId(id);
              const nextBank = findInstitution(linked.find((a) => a.id === id)?.institution)?.name ?? null;
              setEntry((e) => (e ? patchEntry(e, {}, nextBank) : e));
            }}
          />
        ) : null}
        {!linked.length ? <p className="rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] text-ink-muted">Sua conta de investimentos está arquivada. Reative em Configurações, Contas, para adicionar.</p> : null}

        {entry ? (
          <>
            <EntryFields entry={entry} today={today} onChange={(patch) => setEntry((e) => (e ? patchEntry(e, patch, bank) : e))} onChart={onClose} firstRef={firstRef} />
            {entry.class !== "fixed" && entry.class !== "fund" && !entry.asset ? null : (
              <div>
                <DetailList>
                  <DetailSelect label="Dinheiro de" options={options} value={chosen} onChange={setSide} />
                </DetailList>
                <p className="mt-2 px-4 text-[13px] text-ink-muted">{sideNote("buy", money, target)}</p>
              </div>
            )}
          </>
        ) : (
          <p className="text-[14.5px] text-ink-muted">Escolha o tipo para começar.</p>
        )}
      </form>
    </Dialog>
  );
}
