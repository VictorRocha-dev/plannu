import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { AmountField, DetailDate, DetailList, DetailSelect } from "@/components/finance/MoveFields";
import { accountOption } from "@/components/finance/options";
import { HistoryIcon, WalletIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import type { SelectOption } from "@/components/ui/Select";
import type { IconComponent } from "@/components/ui/types";
import type { IsoDate } from "@/domain/dates";
import { isQuoted } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { addInvestmentMoveAction } from "@/server/api/investments-actions";
import type { Holding } from "@/server/api/investments";
import type { QuotedClass } from "@/server/api/market-types";
import { CLASS_INFO } from "./classes";
import { defaultSide, otherAccounts, sideFrom, sideNote, sideValue, type DialogKind } from "./moves";
import { QuotedFields, quotedTotal, type QuotedValues } from "./QuotedFields";
import { formatQuantity, sellVerb } from "./text";

type Props = {
  kind: DialogKind;
  holding: Holding;
  accounts: Account[];
  /** Money of the investment's account that is not invested. */
  spare: number;
  today: IsoDate;
  onClose: () => void;
};

const plain = (label: string, Icon: IconComponent): Omit<SelectOption, "value"> => ({
  label,
  leading: (
    <span className="grid size-6 place-items-center rounded-full bg-surface text-ink-muted">
      <Icon className="size-4" />
    </span>
  ),
});

const TITLES: Record<DialogKind, (h: Holding) => string> = {
  buy: () => "Investir mais",
  sell: (h) => sellVerb(h.class),
  dividend: () => "Registrar proventos",
  value: () => "Atualizar valor",
};

const DONE: Record<DialogKind, string> = { buy: "Aplicação registrada", sell: "Pronto, registrado", dividend: "Proventos registrados", value: "Valor atualizado" };

/** "Investir mais", "Vender"/"Resgatar", "Registrar proventos" and "Atualizar valor": the form, then a word of what it did. */
export function MoveDialog({ kind, holding: h, accounts, spare, today, onClose }: Props) {
  const quoted = isQuoted(h.class) && (kind === "buy" || kind === "sell");
  const selling = kind === "sell";
  const own = h.account_name ?? "a conta do investimento";
  const unit = CLASS_INFO[h.class].unit ?? ["unidade", "unidades"];

  const [values, setValues] = useState<QuotedValues>({ quantity: null, price: null });
  const [amount, setAmount] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [date, setDate] = useState(today);
  const [side, setSide] = useState(() => sideValue(defaultSide(kind, h, accounts, spare)));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const busy = useRef(false);

  const formId = useId();
  const summaryId = useId();
  const firstRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const total = quoted ? quotedTotal(values) : (amount ?? 0);
  const quantity = quoted ? values.quantity : null;
  const tooMany = selling && quoted && quantity !== null && quantity > h.quantity + 1e-9;
  const tooMuch = selling && !quoted && !all && total > h.value_cents && h.value_cents > 0;
  const problem = tooMany
    ? `Você tem ${formatQuantity(h.quantity)} ${h.quantity === 1 ? unit[0] : unit[1]}.`
    : tooMuch
      ? `Hoje ele vale ${formatBRL(h.value_cents)}. Para resgatar tudo, toque em "Tudo".`
      : date > today
        ? "Escolha uma data até hoje."
        : null;
  const ready = Boolean(date) && !problem && (kind === "value" ? amount !== null : total > 0) && (!quoted || (quantity ?? 0) > 0);

  const sides: SelectOption[] = [
    ...(h.account_id !== null ? [{ value: "here", ...plain(h.account_name ?? "Conta do investimento", WalletIcon) }] : []),
    ...otherAccounts(h, accounts).map((a) => ({ ...accountOption(a), description: undefined })),
    ...(kind === "buy" ? [{ value: "before", ...plain("Investido antes do Plannu", HistoryIcon) }] : []),
  ];
  const current = sideFrom(side);
  const target = current.type === "account" ? (accounts.find((a) => a.id === current.id)?.name ?? "a conta") : own;

  const sellAll = () => {
    setAll(!all);
    if (all) return;
    if (quoted) setValues((v) => ({ ...v, quantity: h.quantity }));
    else setAmount(h.value_cents || null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !ready) return;
    busy.current = true;
    primeFeedback();
    start(async () => {
      setError(null);
      const closes = selling && (all || (quoted && quantity !== null && Math.abs(quantity - h.quantity) < 1e-9));
      const r = await addInvestmentMoveAction(h.id, { kind, date, quantity, amount_cents: total, closes, side: kind === "value" ? { type: "here" } : current });
      busy.current = false;
      if (!r.ok) return setError(r.error);
      playFeedback(selling ? "withdrawal" : kind === "value" ? "created" : "deposit");
      setDone(true);
    });
  };

  const close = () => {
    if (!pending) onClose();
  };

  if (done) {
    return (
      <Dialog
        open
        onClose={close}
        size="sm"
        title={<span className="sr-only">{DONE[kind]}</span>}
        footer={
          <Button ref={doneRef} variant="primary" size="lg" className="w-full" aria-describedby={summaryId} onClick={close}>
            Pronto
          </Button>
        }
      >
        <div className="flex flex-col items-center text-center">
          <YelActor scene={selling ? "withdraw" : kind === "buy" ? "save" : "cheer"} size={120} />
          <p id={summaryId} className="num mt-4 text-[22px] leading-8 font-semibold tracking-tight text-balance text-ink">
            {DONE[kind]}
            <span className="mt-1 block text-[15px] leading-6 font-normal text-ink-muted">
              {kind === "value" ? `${h.name} agora vale ${formatBRL(total)}.` : `${formatBRL(total)} em ${h.symbol ?? h.name}.`}
            </span>
          </p>
        </div>
      </Dialog>
    );
  }

  const verb = kind === "buy" ? "Investir" : kind === "sell" ? sellVerb(h.class) : kind === "dividend" ? "Registrar" : "Atualizar";
  const allChip = selling ? (
    <Chip active={all} onClick={sellAll} className="mt-2">
      Tudo
    </Chip>
  ) : null;

  return (
    <Dialog writes
      open
      onClose={close}
      size={quoted ? "md" : "sm"}
      title={`${TITLES[kind](h)}: ${h.symbol ?? h.name}`}
      initialFocus={firstRef}
      footer={
        <>
          {error ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" form={formId} variant="primary" size="lg" className="num w-full" loading={pending} disabled={!ready}>
            {total > 0 ? `${verb} ${formatBRL(total)}` : verb}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
        {quoted ? (
          <QuotedFields
            assetClass={h.class as QuotedClass}
            symbol={h.symbol}
            date={date}
            today={today}
            {...values}
            selling={selling}
            onChange={(patch) => {
              if (patch.quantity !== undefined && patch.quantity !== h.quantity) setAll(false);
              setValues((v) => ({ ...v, ...patch }));
            }}
            quantityError={tooMany ? problem : null}
            quantityRef={firstRef}
            quantityAside={allChip}
          />
        ) : (
          <div className="flex flex-col items-center gap-3">
            <AmountField
              ref={firstRef}
              label={kind === "buy" ? "Quanto você investiu?" : kind === "sell" ? "Quanto você resgatou?" : kind === "dividend" ? "Quanto você recebeu?" : "Quanto ele vale hoje?"}
              value={amount}
              onChange={(cents) => {
                setAmount(cents);
                setAll(false);
              }}
              invalid={Boolean(problem)}
              messageId={summaryId}
            />
            {allChip}
            <p id={summaryId} aria-live="polite" className={cx("min-h-6 text-center text-[14px] leading-6 text-balance", tooMuch ? "font-medium text-danger" : "text-ink-muted")}>
              {tooMuch ? problem : kind === "value" ? "Use o valor que aparece no app do banco." : kind === "dividend" ? "Rendimentos, dividendos ou juros pagos por ele." : null}
            </p>
          </div>
        )}
        <div>
          <DetailList>
            {kind === "value" ? null : <DetailSelect label={kind === "buy" ? "Dinheiro de" : "Para"} options={sides} value={side} onChange={setSide} />}
            <DetailDate value={date} onChange={setDate} />
          </DetailList>
          <p className="mt-2 px-4 text-[13px] text-ink-muted">{sideNote(kind, current, target)}</p>
        </div>
      </form>
    </Dialog>
  );
}
