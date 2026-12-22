"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { CreditCardIcon, ReceiptTextIcon } from "@/components/icons";
import { formatBRL } from "@/domain/money";
import { changeMethodAction, refreshBillingAction, subscribeAction } from "@/server/api/billing-actions";
import type { BillingOverview, PayMethod, PlanOffer } from "@/server/api/billing";
import { cardReady, digitsOf, parseExpiry, type CardFields } from "../card";
import { formatCpf, isValidCpf } from "../cpf";
import { formatCep, formatPhone, isValidCep, isValidPhone } from "../payer";
import { PLANS, type PlanId } from "../pricing";
import { CardForm } from "./CardForm";
import { ChoiceCards } from "./ChoiceCards";
import { PixIcon } from "./icons";
import { Pending } from "./Pending";
import { RefusedScreen } from "./RefusedScreen";
import { renewalScheduled } from "../success";

const EMPTY_CARD: CardFields = { holder: "", number: "", expiry: "", cvv: "" };
const POLL_MS = 4000;
const METHODS = [
  { value: "pix" as const, title: "Pix", detail: "Na hora", icon: PixIcon },
  { value: "credit_card" as const, title: "Cartão", detail: "Na hora", icon: CreditCardIcon },
  { value: "boleto" as const, title: "Boleto", detail: "Até 3 dias úteis", icon: ReceiptTextIcon },
];

/** The plans the API offers, or the known ones while it does not list them. */
function offersOf(overview: BillingOverview): PlanOffer[] {
  if (overview.plans.length) return overview.plans;
  return [
    { ...PLANS.monthly, savingsPercent: 0 },
    { id: "yearly", label: "Anual", months: 12, chargeCents: 19900, monthlyCents: 1658, savingsPercent: 17 },
  ];
}

/**
 * Choose the plan (only when subscribing) and the way to pay, then pay: Pix and boleto show what to pay and wait, the card is
 * charged at once. `mode` "change" is the same for an existing subscription (new card or new method). Reloading keeps a pending
 * Pix or boleto because it comes from GET /billing. When the payment is seen, the person moves on by themselves.
 */
export function PaymentPanel({ overview: initial, holderName, mode = "subscribe", onDone, onState }: { overview: BillingOverview; holderName: string; mode?: "subscribe" | "change"; onDone?: () => void; /** The page around the panel follows the plan chosen and whether a payment is being waited for. */ onState?: (state: { plan: PlanId; waiting: boolean }) => void }) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const offers = offersOf(overview);
  const [plan, setPlan] = useState<PlanId>(overview.pending?.plan ?? overview.plan ?? "monthly");
  const [method, setMethod] = useState<PayMethod>("pix");
  const [name, setName] = useState(holderName);
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [card, setCard] = useState<CardFields>(EMPTY_CARD);
  // A card also asks for the payer's phone, postal code and address number: Asaas needs them to approve it.
  const [phone, setPhone] = useState("");
  const [cep, setCep] = useState("");
  const [addressNumber, setAddressNumber] = useState("");
  /** Something to fix in the form, said right above the button. */
  const [refusal, setRefusal] = useState<string | null>(null);
  /** The payment was sent and did not go through: a screen of its own. */
  const [failed, setFailed] = useState<{ method: PayMethod; reason: string } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [pendingCall, start] = useTransition();
  const pending = overview.pending && !choosing ? overview.pending : null;
  const offer = offers.find((o) => o.id === plan) ?? offers[0];
  const waiting = pending !== null;
  useEffect(() => onState?.({ plan, waiting }), [plan, waiting, onState]);

  const finish = () => {
    if (mode === "subscribe") router.push("/assinatura/sucesso");
    else {
      router.refresh();
      onDone?.();
    }
  };

  // A Pix or a boleto waits: ask again every few seconds, only while the tab is in front, and move on when it is paid.
  useEffect(() => {
    if (!pending) return;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await refreshBillingAction();
      if (!r.ok || !r.data) return;
      if (r.data.status === "active" && !r.data.pending) finish();
      else setOverview(r.data);
    };
    const timer = setInterval(tick, POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish only reads stable props
  }, [pending?.id]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setRefusal(null);
    if (!name.trim() || !isValidCpf(cpf)) {
      setCpfError(name.trim() ? "Informe um CPF válido." : null);
      if (!name.trim()) setRefusal("Informe o nome de quem paga.");
      return;
    }
    if (method === "credit_card" && !(isValidPhone(phone) && isValidCep(cep) && addressNumber.trim())) {
      setRefusal("Confira o telefone com DDD, o CEP e o número do endereço.");
      return;
    }
    const holder = { name: name.trim(), cpf, ...(method === "credit_card" ? { phone: digitsOf(phone), postalCode: digitsOf(cep), addressNumber: addressNumber.trim() } : {}) };
    let cardInput: { holderName: string; number: string; expiryMonth: string; expiryYear: string; cvv: string } | undefined;
    if (method === "credit_card") {
      if (!cardReady(card)) {
        setRefusal("Confira os dados do cartão.");
        return;
      }
      const exp = parseExpiry(card.expiry);
      cardInput = { holderName: card.holder.trim(), number: digitsOf(card.number), expiryMonth: String(exp?.month ?? "").padStart(2, "0"), expiryYear: String(exp?.year ?? ""), cvv: card.cvv };
    }
    start(async () => {
      const request = { method, holder, ...(cardInput ? { card: cardInput } : {}) };
      const r = mode === "subscribe" ? await subscribeAction(plan, request) : await changeMethodAction(request);
      // The card is gone from memory as soon as the answer is here, whatever it said.
      setCard(EMPTY_CARD);
      cardInput = undefined;
      if (!r.ok) {
        // Changing the card happens inside a dialog of the settings: the reason stays there.
        if (mode === "change") setRefusal(r.error);
        else setFailed({ method, reason: r.error });
        return;
      }
      if (!r.data) return;
      setOverview(r.data);
      setChoosing(false);
      if ((r.data.status === "active" && !r.data.pending) || renewalScheduled(r.data)) finish();
    });
  };

  /** Asks for the open charge again: Asaas may have a newer code for it. When it does not, the form makes another charge. */
  const renew = async () => {
    const r = await refreshBillingAction();
    if (!r.ok) {
      notify.error(r.error);
      return;
    }
    if (r.data) setOverview(r.data);
    const until = r.data?.pending?.pix?.expiresAt;
    if (until && new Date(until).getTime() <= Date.now()) setChoosing(true);
  };

  if (pending) return <Pending payment={pending} onChoose={() => setChoosing(true)} onRenew={renew} />;

  return (
    <>
      <form onSubmit={submit} noValidate className="grid gap-5" aria-label="Pagamento">
        {mode === "subscribe" ? (
          <fieldset className="grid gap-2.5">
            <legend className="mb-2 text-[14px] font-semibold">Plano</legend>
            <ChoiceCards<PlanId>
              label="Plano"
              columns={2}
              value={plan}
              onChange={setPlan}
              choices={offers.map((o) => ({
                value: o.id,
                title: o.label,
                badge: o.savingsPercent > 0 ? `economize ${o.savingsPercent}%` : undefined,
                detail: (
                  <>
                    <span className="num font-semibold text-ink">{formatBRL(o.monthlyCents)}</span> por mês{o.months > 1 ? (
                      <>
                        , cobrado <span className="whitespace-nowrap">{formatBRL(o.chargeCents)}</span> por ano
                      </>
                    ) : null}
                  </>
                ),
              }))}
            />
          </fieldset>
        ) : null}

        <fieldset className="grid gap-2.5">
          <legend className="mb-2 text-[14px] font-semibold">Forma de pagamento</legend>
          <ChoiceCards<PayMethod> label="Forma de pagamento" columns={3} value={method} onChange={setMethod} choices={METHODS} />
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Nome de quem paga" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} disabled={pendingCall} />
          <TextField label="CPF" name="cpf" autoComplete="off" inputMode="numeric" placeholder="000.000.000-00" maxLength={14} value={cpf} disabled={pendingCall}
            onChange={(e) => { setCpf(formatCpf(e.target.value)); setCpfError(null); }} error={cpfError} />
        </div>

        {method === "credit_card" ? (
          <>
            <CardForm value={card} onChange={setCard} disabled={pendingCall} />
            <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr_.7fr]">
              <TextField label="Telefone com DDD" name="tel" autoComplete="tel-national" inputMode="tel" placeholder="(11) 91234-5678" value={phone} disabled={pendingCall} onChange={(e) => setPhone(formatPhone(e.target.value))} />
              <TextField label="CEP" name="postal-code" autoComplete="postal-code" inputMode="numeric" placeholder="00000-000" value={cep} disabled={pendingCall} onChange={(e) => setCep(formatCep(e.target.value))} />
              <TextField label="Número" name="address-number" autoComplete="off" value={addressNumber} disabled={pendingCall} onChange={(e) => setAddressNumber(e.target.value.slice(0, 10))} />
            </div>
          </>
        ) : null}
        {method === "pix" ? <p className="text-[14px] text-ink-muted">Você recebe um QR Code e um código para copiar. O acesso é liberado assim que o Pix é pago.</p> : null}
        {method === "boleto" ? <p className="text-[14px] text-ink-muted">O banco pode levar até 3 dias úteis para avisar o pagamento. Para entrar na hora, prefira Pix ou cartão.</p> : null}

        {refusal ? (
          <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-medium text-danger">
            {refusal}
          </p>
        ) : null}

        <Button type="submit" variant="primary" size="lg" loading={pendingCall} className="w-full">
          {method === "pix" ? "Gerar Pix" : method === "boleto" ? "Gerar boleto" : mode === "subscribe" ? `Pagar ${formatBRL(offer.chargeCents)}` : "Salvar cartão"}
        </Button>
        <p className="text-center text-[12.5px] text-ink-subtle">Pagamento processado pelo Asaas. Os dados do cartão não ficam guardados aqui.</p>
      </form>
      {failed ? (
        <RefusedScreen
          method={failed.method}
          reason={failed.reason}
          onBack={() => setFailed(null)}
          onSwitch={(other) => {
            setMethod(other);
            setFailed(null);
          }}
        />
      ) : null}
    </>
  );
}
