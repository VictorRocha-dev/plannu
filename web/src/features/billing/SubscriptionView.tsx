"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarIcon, CircleAlertIcon, CreditCardIcon, HistoryIcon, ReceiptTextIcon, WalletIcon, type IconType } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { notify } from "@/components/ui/Toaster";
import { brDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { BillingOverview, PaymentEntry } from "@/server/api/billing";
import { cancelSubscriptionAction, changePlanAction } from "@/server/api/billing-actions";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { PlanId } from "./pricing";
import { accessUntil, PAYMENT_METHOD, PAYMENT_STATUS, planText, statusSummary } from "./labels";
import { SELF_HOST_HREF } from "@/config/public-links";
import { PRODUCT_NAME } from "./pricing";
import { PaymentPanel } from "./pay/PaymentPanel";

type Props = {
  overview: BillingOverview;
  history: PaymentEntry[];
  /** Asaas could not be reached for the history. */
  historyUnavailable: boolean;
  /** The name of the person, to start the payer's name with. */
  holderName: string;
};

const METHOD_NAME = { pix: "Pix", boleto: "Boleto", credit_card: "Cartão de crédito" } as const;

/** Where the next charge goes: the card (brand and last four digits), or Pix or boleto. */
function methodText(o: BillingOverview): string {
  if (o.card) return `${o.card.brand.charAt(0)}${o.card.brand.slice(1).toLowerCase()} final ${o.card.last4}`;
  return o.method ? METHOD_NAME[o.method] : "Nenhuma ainda";
}

/** Assinatura (a tab of Configurações): the plan, the next charge and how it is paid, with the actions to change them, and the payments made. */
export function SubscriptionView({ overview, history, historyUnavailable, holderName }: Props) {
  const [dialog, setDialog] = useState<"plan" | "method" | "cancel" | null>(null);
  const summary = statusSummary(overview);
  // Inactive (never paid, ended, refused) or waiting for a Pix or a boleto: the way to pay is right here on the page.
  const activate = overview.access === "read_only" || overview.pending !== null || overview.status === "canceled";
  const paying = overview.status === "active" || overview.status === "past_due";

  return (
    <>
      <p className="mb-4 max-w-3xl text-[14px] text-ink-muted">{`Seu plano do ${PRODUCT_NAME}, como é pago e os pagamentos feitos.`}</p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-5">
          <section aria-labelledby="subscription-status" className="min-w-0 overflow-hidden rounded-3xl border border-line bg-surface">
            <div className="bg-linear-to-br from-accent-soft to-surface p-5 sm:p-7">
              <Tag tone={summary.tone}>{summary.badge}</Tag>
              <h2 id="subscription-status" className="mt-3 text-[24px] leading-8 font-semibold tracking-tight text-ink">
                {summary.title}
              </h2>
              <p className="mt-1 max-w-xl text-[14.5px] leading-relaxed text-ink-muted">{summary.detail}</p>
            </div>
            <dl className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7">
              <Fact icon={CreditCardIcon} label="Plano" value={overview.plan ? `${PRODUCT_NAME} ${planText(overview.plan)}` : "Nenhum plano escolhido"} />
              <Fact icon={CalendarIcon} label="Próxima cobrança" value={overview.nextCharge ? `${formatBRL(overview.nextCharge.cents)} em ${brDate(overview.nextCharge.date)}` : "Nenhuma cobrança agendada"} />
              <Fact icon={WalletIcon} label="Forma de pagamento" value={methodText(overview)} />
              {overview.status !== "canceled" && overview.nextPlan && overview.nextPlan !== overview.plan ? <Fact icon={HistoryIcon} label="Troca de plano" value={`${planText(overview.nextPlan)}, a partir da próxima cobrança`} /> : null}
            </dl>
            {paying || overview.canCancel ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4 sm:px-7">
                {paying ? <Button onClick={() => setDialog("plan")}>Trocar de plano</Button> : null}
                {paying ? <Button onClick={() => setDialog("method")}>Trocar cartão ou forma de pagamento</Button> : null}
                {overview.canCancel ? (
                  <Button variant="dangerOutline" onClick={() => setDialog("cancel")}>
                    Cancelar assinatura
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>

          {activate ? (
            <section aria-labelledby="activate-title" className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
              <h2 id="activate-title" className="text-[18px] font-semibold tracking-tight">
                {overview.pending ? "Pagamento em aberto" : "Ativar o plano"}
              </h2>
              <p className="mt-1 mb-5 text-[14px] text-ink-muted">Escolha como pagar. Com o pagamento confirmado, tudo volta a funcionar na hora.</p>
              <PaymentPanel overview={overview} holderName={holderName} />
              <p className="mt-4 text-[13.5px] text-ink-muted">
                Prefere não pagar?{" "}
                <Link href={SELF_HOST_HREF} className="font-semibold text-accent-text underline underline-offset-2 hover:no-underline">
                  Hospedar por conta própria
                </Link>
                .
              </p>
            </section>
          ) : null}
        </div>

        <HistoryPanel history={history} unavailable={historyUnavailable} />
      </div>

      <PlanDialog open={dialog === "plan"} onClose={() => setDialog(null)} overview={overview} />
      <Dialog open={dialog === "method"} onClose={() => setDialog(null)} size="md" title="Trocar cartão ou forma de pagamento" description="A próxima cobrança já sai pela nova forma.">
        <PaymentPanel overview={{ ...overview, pending: null }} holderName={holderName} mode="change" onDone={() => setDialog(null)} />
      </Dialog>
      <CancelDialog open={dialog === "cancel"} onClose={() => setDialog(null)} overview={overview} />
    </>
  );
}

function PlanDialog({ open, onClose, overview }: { open: boolean; onClose: () => void; overview: BillingOverview }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>(overview.nextPlan ?? overview.plan ?? "monthly");
  const [pending, start] = useTransition();
  const offers = overview.plans.length ? overview.plans : [];
  const chosen = offers.find((o) => o.id === plan);
  const save = () =>
    start(async () => {
      const r = await changePlanAction(plan);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Plano trocado.");
      onClose();
      router.refresh();
    });
  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      size="sm"
      title="Trocar de plano"
      description={`A troca vale a partir da próxima cobrança${overview.periodEndsOn ? `, depois de ${brDate(overview.periodEndsOn)}` : ""}. Até lá, nada muda.`}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Voltar
          </Button>
          <Button variant="primary" loading={pending} onClick={save} disabled={plan === (overview.nextPlan ?? overview.plan)}>
            Trocar de plano
          </Button>
        </>
      }
    >
      <SegmentedControl<PlanId> label="Plano" fullWidth value={plan} onChange={setPlan} options={offers.map((o) => ({ value: o.id, label: o.label }))} />
      {chosen ? (
        <p className="mt-3 text-[14px] text-ink-muted">
          <span className="num font-semibold text-ink">{formatBRL(chosen.chargeCents)}</span> {chosen.months === 1 ? "por mês" : `por ano (${formatBRL(chosen.monthlyCents)} por mês)`}
          {chosen.savingsPercent > 0 ? `, ${chosen.savingsPercent}% mais barato` : ""}.
        </p>
      ) : null}
    </Dialog>
  );
}

function Fact({ icon: Glyph, label, value }: { icon: IconType; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-surface-muted px-4 py-3.5">
      <Glyph aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-subtle" />
      <div className="min-w-0">
        <dt className="text-[13px] text-ink-muted">{label}</dt>
        <dd className="text-[15px] font-semibold text-ink">{value}</dd>
      </div>
    </div>
  );
}

function HistoryPanel({ history, unavailable }: { history: PaymentEntry[]; unavailable: boolean }) {
  return (
    <section aria-labelledby="payment-history" className="min-w-0 rounded-3xl border border-line bg-surface">
      <h2 id="payment-history" className="border-b border-line px-5 py-4 text-[15px] font-bold tracking-[-0.01em] text-ink sm:px-6">
        Pagamentos
      </h2>
      {unavailable ? (
        <EmptyState compact icon={CircleAlertIcon} title="Histórico indisponível agora" description="Não foi possível consultar o Asaas. Tente de novo em instantes." />
      ) : history.length === 0 ? (
        <EmptyState compact icon={HistoryIcon} title="Nenhum pagamento ainda" description="As cobranças da sua assinatura aparecem aqui." />
      ) : (
        <ul className="divide-y divide-line">
          {history.map((p) => {
            const status = PAYMENT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as const };
            const open = p.status === "PENDING" || p.status === "OVERDUE";
            const link = open ? p.invoiceUrl : (p.receiptUrl ?? p.invoiceUrl);
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                <div className="min-w-0">
                  <p className="num text-[15px] font-semibold text-ink">{formatBRL(p.cents)}</p>
                  <p className="text-[13px] text-ink-muted">
                    {p.paidOn ? `Pago em ${brDate(p.paidOn)}` : `Vence em ${brDate(p.dueDate)}`} · {PAYMENT_METHOD[p.method] ?? "Outro"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Tag tone={status.tone}>{status.label}</Tag>
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] font-semibold text-accent-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus max-sm:h-10"
                    >
                      <ReceiptTextIcon aria-hidden="true" className="size-[18px]" />
                      {open ? "Pagar" : "Ver recibo"}
                      <span className="sr-only"> de {formatBRL(p.cents)} (abre em nova aba)</span>
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CancelDialog({ open, onClose, overview }: { open: boolean; onClose: () => void; overview: BillingOverview }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const until = accessUntil(overview);

  const confirm = () =>
    start(async () => {
      const r = await cancelSubscriptionAction();
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Assinatura cancelada.");
      onClose();
      router.refresh();
    });

  return (
    <Dialog
      open={open}
      alert
      onClose={pending ? () => undefined : onClose}
      size="sm"
      tone="danger"
      icon={CircleAlertIcon}
      title="Cancelar a assinatura?"
      description={`Não haverá novas cobranças. Você continua usando${until ? ` até ${brDate(until)}` : " até o fim do período pago"}; depois, seus dados ficam em modo somente leitura.`}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Manter assinatura
          </Button>
          <Button variant="danger" loading={pending} onClick={confirm}>
            Cancelar assinatura
          </Button>
        </>
      }
    />
  );
}
