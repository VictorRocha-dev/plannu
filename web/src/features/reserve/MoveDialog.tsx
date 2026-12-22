import { startTransition, useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { accountOption } from "@/components/finance/options";
import { WalletIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { fieldBoxClasses } from "@/components/ui/fieldStyles";
import type { SelectOption } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import type { IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { forecastReserve, type MoveKind, type WithdrawReason } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { markCelebratedAction, moveReserveAction } from "@/server/api/reserve-actions";
import type { Reserve } from "@/server/api/reserve";
import { AmountField, DetailDate, DetailList, DetailSelect } from "@/components/finance/MoveFields";
import { QuickAmounts, Reasons } from "./MoveFields";
import { moveOf, MoveResult, type Move } from "./MoveResult";
import { linkedAccounts, shortMoney } from "./status";

/** The other side is not an account of the app. */
const OUTSIDE = "outside";
const outsideOption = (label: string): SelectOption => ({
  value: OUTSIDE,
  label,
  leading: (
    <span className="grid size-6 place-items-center rounded-full bg-surface text-ink-muted">
      <WalletIcon className="size-4" />
    </span>
  ),
});
const optionOf = (a: Account): SelectOption => ({ ...accountOption(a), description: undefined });
const idOf = (value: string) => value.slice(1);

type Props = {
  kind: MoveKind;
  /** With at least one linked account that is not archived. */
  reserve: Reserve;
  accounts: Account[];
  today: IsoDate;
  /** Gets the milestone celebrated here, if any. */
  onClose: (celebrated?: number) => void;
};

/** "Guardar" and "Resgatar": the form, then what it did to the reserve. */
export function MoveDialog({ kind, reserve, accounts, today, onClose }: Props) {
  const deposit = kind === "deposit";
  const linked = linkedAccounts(reserve, accounts);
  const others = accounts.filter((a) => !linked.includes(a));
  const everyday = others.find((a) => a.kind === "checking" && a.include_in_total) ?? others.find((a) => a.include_in_total);

  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  // Withdrawals start at the account with the most money.
  const [account, setAccount] = useState(() => `a${(deposit ? linked[0] : linked.reduce((top, a) => (a.balance_cents > top.balance_cents ? a : top))).id}`);
  const [other, setOther] = useState(everyday ? `a${everyday.id}` : OUTSIDE);
  const [reason, setReason] = useState<WithdrawReason | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Move | null>(null);
  const [pending, start] = useTransition();

  const formId = useId();
  const summaryId = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  // The submit button is gone by then.
  useEffect(() => {
    if (result) doneRef.current?.focus();
  }, [result]);

  const balance = linked.find((a) => a.id === idOf(account))?.balance_cents ?? 0;
  const problem = !deposit && amount && amount > balance ? (balance > 0 ? `Esta conta tem ${formatBRL(balance)}. Escolha um valor até esse.` : "Esta conta não tem saldo para resgatar.") : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || !amount || !date || problem) return;
    primeFeedback();
    const move = moveOf(kind, amount, reserve, deposit ? null : reason);
    start(async () => {
      setError(null);
      const r = await moveReserveAction({
        kind,
        amount_cents: amount,
        account_id: idOf(account),
        other_account_id: other === OUTSIDE ? null : idOf(other),
        date,
        reason: move.reason,
        notes: deposit ? null : notes,
      });
      if (!r.ok) return setError(r.error);
      playFeedback(move.conquered ? "milestone" : kind);
      setResult(move);
    });
  };

  const close = () => {
    // The move is already saved once there is a result; "pending" then only means the page behind is still refreshing.
    if (pending && !result) return;
    if (!result?.conquered) return onClose();
    const { conquered } = result;
    onClose(conquered);
    startTransition(async () => {
      const r = await markCelebratedAction(conquered);
      if (!r.ok) notify.error(r.error);
    });
  };

  if (result) {
    return (
      <Dialog
        open
        onClose={close}
        size="sm"
        title={<span className="sr-only">{deposit ? "Dinheiro guardado" : "Dinheiro resgatado"}</span>}
        footer={
          <Button key="done" ref={doneRef} variant="primary" size="lg" className="w-full" aria-describedby={summaryId} onClick={close}>
            Pronto
          </Button>
        }
      >
        <MoveResult move={result} summaryId={summaryId} />
      </Dialog>
    );
  }

  const verb = deposit ? "Guardar" : "Resgatar";
  const ownAccount = linked.length > 1 ? <DetailSelect label={deposit ? "Para" : "De"} options={linked.map(optionOf)} value={account} onChange={setAccount} /> : null;
  const otherAccount = <DetailSelect label={deposit ? "De" : "Para"} options={[...others.map(optionOf), outsideOption(deposit ? "De fora do app" : "Para fora do app")]} value={other} onChange={setOther} />;

  return (
    <Dialog writes
      open
      onClose={close}
      size="sm"
      title={deposit ? "Guardar na reserva" : "Resgatar da reserva"}
      initialFocus={amountRef}
      footer={
        <>
          {error ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button key="submit" type="submit" form={formId} variant="primary" size="lg" className="num w-full" loading={pending} disabled={!amount || !date || Boolean(problem)}>
            {amount ? `${verb} ${formatBRL(amount)}` : verb}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3">
          <YelActor scene={deposit ? "save" : "withdraw"} size={96} />
          <AmountField ref={amountRef} label={deposit ? "Quanto você vai guardar?" : "De quanto você precisa?"} value={amount} onChange={setAmount} invalid={Boolean(problem)} messageId={summaryId} />
          <p id={summaryId} aria-live="polite" className={cx("num min-h-6 text-center text-[14.5px] leading-6 text-balance", problem ? "font-medium text-danger" : "text-ink-muted")}>
            {problem ?? (amount ? <Outcome move={moveOf(kind, amount, reserve)} /> : deposit ? null : "Você guardou para momentos assim.")}
          </p>
        </div>

        {deposit ? (
          <QuickAmounts monthly={forecastReserve(reserve.plan, reserve.current_cents, today)?.monthly_cents ?? 0} value={amount} onPick={setAmount} />
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="text-[15px] font-semibold text-ink">
              Conte pra gente o que aconteceu <span className="text-[14px] font-normal text-ink-muted">(se quiser)</span>
            </h3>
            <Reasons value={reason} onChange={setReason} />
            <input aria-label="Quer contar mais?" placeholder="Quer contar mais?" value={notes} onChange={(e) => setNotes(e.target.value)} autoComplete="off" maxLength={300} className={fieldBoxClasses({ className: "h-11 px-3.5" })} />
          </div>
        )}

        <div>
          <DetailList>
            {deposit ? otherAccount : ownAccount}
            {deposit ? ownAccount : otherAccount}
            <DetailDate value={date} onChange={setDate} />
          </DetailList>
          {other === OUTSIDE ? <p className="mt-2 px-4 text-[13px] text-ink-muted">{deposit ? "Conta como receita do mês." : "Conta como despesa do mês."}</p> : null}
        </div>
      </form>
    </Dialog>
  );
}

/** Where the typed amount leads, before confirming. */
function Outcome({ move: { kind, after, conquered } }: { move: Move }) {
  const total = <strong className="font-semibold text-ink">{shortMoney(after.current_cents)}</strong>;
  if (kind === "withdrawal") return <>Você continua com {total} guardados.</>;
  if (!conquered) return <>Sua reserva vai para {total}.</>;
  return (
    <>
      Sua reserva vai para {total} e <span className="font-semibold text-accent-text">{conquered >= after.plan.target_cents ? "fica completa" : `conquista a etapa de ${shortMoney(conquered)}`}</span>.
    </>
  );
}
