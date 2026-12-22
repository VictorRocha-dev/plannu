"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatBRL } from "@/domain/money";
import { changeMethodAction, refreshBillingAction, subscribeAction } from "@/server/api/billing-actions";
import type { BillingOverview, PayMethod, PlanOffer } from "@/server/api/billing";
import { cardReady, digitsOf, parseExpiry, type CardFields } from "../card";
import { formatCpf, isValidCpf } from "../cpf";
import { PLANS, type PlanId } from "../pricing";
import { CardForm } from "./CardForm";
import { Pending } from "./Pending";

const EMPTY_CARD: CardFields = { holder: "", number: "", expiry: "", cvv: "" };
const POLL_MS = 4000;
const METHODS = [
  { value: "pix", label: "Pix" },
  { value: "credit_card", label: "Cartão" },
  { value: "boleto", label: "Boleto" },
] as const;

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
export function PaymentPanel({ overview: initial, holderName, mode = "subscribe", onDone }: { overview: BillingOverview; holderName: string; mode?: "subscribe" | "change"; onDone?: () => void }) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const offers = offersOf(overview);
  const [plan, setPlan] = useState<PlanId>(overview.pending?.plan ?? overview.plan ?? "monthly");
  const [method, setMethod] = useState<PayMethod>("pix");
  const [name, setName] = useState(holderName);
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [card, setCard] = useState<CardFields>(EMPTY_CARD);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [pendingCall, start] = useTransition();
  const pending = overview.pending && !choosing ? overview.pending : null;
  const offer = offers.find((o) => o.id === plan) ?? offers[0];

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
    const holder = { name: name.trim(), cpf };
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
        setRefusal(r.error);
        return;
      }
      if (!r.data) return;
      setOverview(r.data);
      setChoosing(false);
      if (r.data.status === "active" && !r.data.pending) finish();
    });
  };

  if (pending) return <Pending payment={pending} onChoose={() => setChoosing(true)} />;

  return (
    <form onSubmit={submit} noValidate className="grid gap-5" aria-label="Pagamento">
      {mode === "subscribe" ? (
        <fieldset className="grid gap-2.5">
          <legend className="mb-2 text-[14px] font-semibold">Plano</legend>
          <SegmentedControl<PlanId> label="Plano" fullWidth value={plan} onChange={setPlan} options={offers.map((o) => ({ value: o.id, label: o.label }))} />
          <p className="text-[14px] text-ink-muted" aria-live="polite">
            <span className="num text-[22px] font-semibold text-ink">{formatBRL(offer.chargeCents)}</span> {offer.months === 1 ? "por mês" : `por ano, ${formatBRL(offer.monthlyCents)} por mês`}
            {offer.savingsPercent > 0 ? <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[12.5px] font-semibold text-success">economize {offer.savingsPercent}%</span> : null}
          </p>
        </fieldset>
      ) : null}

      <fieldset className="grid gap-2.5">
        <legend className="mb-2 text-[14px] font-semibold">Forma de pagamento</legend>
        <SegmentedControl<PayMethod> label="Forma de pagamento" fullWidth value={method} onChange={setMethod} options={[...METHODS]} />
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Nome de quem paga" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} disabled={pendingCall} />
        <TextField label="CPF" name="cpf" autoComplete="off" inputMode="numeric" placeholder="000.000.000-00" maxLength={14} value={cpf} disabled={pendingCall}
          onChange={(e) => { setCpf(formatCpf(e.target.value)); setCpfError(null); }} error={cpfError} />
      </div>

      {method === "credit_card" ? <CardForm value={card} onChange={setCard} disabled={pendingCall} /> : null}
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
  );
}
