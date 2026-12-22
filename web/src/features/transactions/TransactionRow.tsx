"use client";

import { useWriteGuard } from "@/components/ui/WriteAccess";
import { ArrowRightIcon, DislikeIcon, LikeIcon } from "@/components/icons";
import { useTransition } from "react";
import { Amount } from "@/components/finance/Amount";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { useLookup } from "@/components/finance/RefsContext";
import { notify } from "@/components/ui/Toaster";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { setPaidAction } from "@/server/api/transactions-actions";
import { shownCents } from "./totals";
import { TransactionBadges, TransactionMark } from "./TransactionBadges";

type Props = {
  transaction: Transaction;
  today: string;
  /** Shows the category under the description. */
  detailed: boolean;
  selecting: boolean;
  selected: boolean;
  /** Opens the drawer, or toggles the row while selecting. */
  onPress: () => void;
  /** Account whose statement is being read: gives transfers a sign. */
  account?: string;
};

/** One line of Lançamentos: bubble, description, status icons, origin at a fixed middle column, value and the paid thumb. */
export function TransactionRow({ transaction: t, today, detailed, selecting, selected, onPress, account }: Props) {
  const refs = useLookup();
  const [pending, start] = useTransition();
  const onCard = t.card_id !== null && t.type !== "invoice_payment";
  const origin = onCard ? refs.card(t.card_id) : refs.account(t.account_id);
  const originName = origin?.name.trim() ?? (onCard ? "Cartão arquivado" : "Conta arquivada");
  const to = refs.account(t.to_account_id);
  const cents = shownCents(t, account);
  // Card purchases are settled by their bill and bill payments are always paid: neither has a thumb. Nor do the lançamentos of an investment, managed on its page.
  const canPay = t.card_id === null && !t.investment_kind;
  const incoming = t.type !== "transfer" && t.amount_cents > 0;
  const status = t.paid ? (incoming ? "Recebido" : "Pago") : t.date < today ? "Atrasado" : incoming ? "Não recebido" : "Não pago";
  const subtitle = t.type === "transfer" ? "Transferência" : t.type === "invoice_payment" ? `Fatura ${refs.card(t.card_id)?.name.trim() ?? ""}` : (refs.category(t.category_id)?.name ?? "Sem categoria");

  const blocked = useWriteGuard();
  const togglePaid = () => {
    if (blocked()) return;
    start(async () => {
      const r = await setPaidAction(t.id, !t.paid);
      if (!r.ok) notify.error(r.error);
    });
  };

  return (
    <li className={cx("relative flex items-center rounded-xl transition-colors hover:bg-accent-soft", selected && "bg-accent-soft")}>
      {selecting ? <input type="checkbox" aria-label={`Selecionar ${t.description}`} checked={selected} onChange={onPress} className="ml-2 size-4 shrink-0 accent-[var(--yv-accent)] sm:ml-5 sm:-mr-2" /> : null}
      <button type="button" onClick={onPress} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left sm:px-6">
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <TransactionMark transaction={t} size={40} />
          <span className="min-w-0">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate text-[14.5px] font-medium text-ink">{t.description}</span>
              {t.installment_total ? (
                <span className="num shrink-0 text-[12.5px] text-ink-muted">
                  {t.installment_number}/{t.installment_total}
                </span>
              ) : null}
            </span>
            {detailed ? <span className="block truncate text-[13px] text-ink-muted max-sm:hidden">{subtitle}</span> : null}
            {/* Phones have no room for the origin beside the value: it goes under the description, which gets the width. */}
            <span aria-hidden="true" className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] text-ink-muted sm:hidden">
              <InstitutionMark shape={onCard ? "square" : "round"} institution={origin?.institution ?? null} color={origin?.color} name={originName} size={16} />
              <span className="truncate">
                {originName}
                {t.type === "transfer" ? ` para ${to?.name.trim() ?? "conta arquivada"}` : detailed ? `, ${subtitle}` : null}
              </span>
            </span>
          </span>
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 md:flex">
            <TransactionBadges transaction={t} />
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 md:w-[46%]">
          <InstitutionMark shape={onCard ? "square" : "round"} institution={origin?.institution ?? null} color={origin?.color} name={originName} size={24} className="max-sm:hidden" />
          {t.type === "transfer" ? (
            <>
              <ArrowRightIcon aria-hidden="true" className="size-[18px] text-ink-subtle max-sm:hidden" />
              <InstitutionMark institution={to?.institution ?? null} color={to?.color} name={to?.name ?? "?"} size={24} className="max-sm:hidden" />
              <span className="sr-only">
                {originName} para {to?.name ?? "conta arquivada"}
              </span>
            </>
          ) : (
            <span className="truncate text-[14px] text-ink-muted max-md:sr-only">{originName}</span>
          )}
          <Amount cents={cents} tone={t.type === "transfer" ? "plain" : "auto"} className={cx("ml-auto pl-1 text-[14.5px] font-semibold", (cents < 0 || t.type === "transfer") && "text-ink", canPay && "pr-9 sm:pr-8")} />
        </span>
      </button>
      {canPay ? (
        <Tooltip content={status}>
          <button
            type="button"
            disabled={pending}
            onClick={togglePaid}
            aria-label={`${t.description}: ${status.toLowerCase()}. ${t.paid ? "Marcar como não pago" : "Marcar como pago"}`}
            className="absolute right-0 grid size-9 place-items-center rounded-full hover:bg-surface disabled:opacity-50 max-sm:-right-1 max-sm:size-11 sm:right-2"
          >
            {t.paid ? <LikeIcon aria-hidden="true" variant="bold" className="size-5 text-info" /> : <DislikeIcon aria-hidden="true" className="size-5 text-ink-subtle" />}
          </button>
        </Tooltip>
      ) : null}
    </li>
  );
}
