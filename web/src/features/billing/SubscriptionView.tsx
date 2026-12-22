"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { CalendarDaysIcon, CalendarIcon, CircleAlertIcon, CreditCardIcon, HistoryIcon, ReceiptTextIcon, type IconType } from "@/components/icons";
import { Page } from "@/components/layout/Page";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { brDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { cancelSubscriptionAction, subscribeAction } from "@/server/billing/actions";
import type { BillingOverview, PaymentEntry } from "@/server/billing/service";
import { formatCpf, isValidCpf } from "./cpf";
import { accessUntil, PAYMENT_METHOD, PAYMENT_STATUS, planText, statusSummary } from "./labels";
import { PLANS, PRODUCT_NAME, yearlySavingsPercent, type PlanId } from "./pricing";

type Props = {
  overview: BillingOverview;
  history: PaymentEntry[];
  /** Asaas could not be reached for the history. */
  historyUnavailable: boolean;
};

/** /assinatura: the subscription state, "Assinar", "Cancelar assinatura" and the payments made through Asaas. */
export function SubscriptionView({ overview, history, historyUnavailable }: Props) {
  const [dialog, setDialog] = useState<"subscribe" | "cancel" | null>(null);
  const summary = statusSummary(overview);
  const canSubscribe = overview.status !== "active" && overview.status !== "comp";
  const pendingInvoice = history.find((p) => (p.status === "PENDING" || p.status === "OVERDUE") && p.invoiceUrl);

  return (
    <Page title="Assinatura" description={`Seu plano do ${PRODUCT_NAME}, a próxima cobrança e os pagamentos feitos.`}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section aria-labelledby="subscription-status" className="min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone={summary.tone}>{summary.badge}</Tag>
          </div>
          <h2 id="subscription-status" className="mt-3 text-[22px] leading-8 font-semibold tracking-tight text-ink">
            {summary.title}
          </h2>
          <p className="mt-1 max-w-xl text-[14.5px] leading-relaxed text-ink-muted">{summary.detail}</p>

          <dl className="mt-6 grid gap-3 sm:grid-cols-2">
            <Fact icon={CreditCardIcon} label="Plano" value={overview.plan ? `${PRODUCT_NAME} ${planText(overview.plan)}` : "Nenhum plano escolhido"} />
            <Fact
              icon={CalendarIcon}
              label="Próxima cobrança"
              value={overview.nextCharge ? `${formatBRL(overview.nextCharge.cents)} em ${brDate(overview.nextCharge.date)}` : "Nenhuma cobrança agendada"}
            />
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-6">
            {overview.status === "past_due" && pendingInvoice?.invoiceUrl ? (
              <a href={pendingInvoice.invoiceUrl} className={buttonClasses("primary")}>
                Pagar fatura pendente
              </a>
            ) : canSubscribe ? (
              <Button variant="primary" onClick={() => setDialog("subscribe")}>
                Assinar
              </Button>
            ) : null}
            {overview.canCancel ? (
              <Button variant="dangerOutline" onClick={() => setDialog("cancel")}>
                Cancelar assinatura
              </Button>
            ) : null}
          </div>
        </section>

        <HistoryPanel history={history} unavailable={historyUnavailable} />
      </div>

      <SubscribeDialog open={dialog === "subscribe"} onClose={() => setDialog(null)} overview={overview} />
      <CancelDialog open={dialog === "cancel"} onClose={() => setDialog(null)} overview={overview} />
    </Page>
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

function SubscribeDialog({ open, onClose, overview }: { open: boolean; onClose: () => void; overview: BillingOverview }) {
  const [plan, setPlan] = useState<PlanId>(overview.plan ?? "yearly");
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const askCpf = !overview.hasCustomer;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (askCpf && !isValidCpf(cpf)) {
      setCpfError("Informe um CPF válido.");
      return;
    }
    start(async () => {
      const r = await subscribeAction(plan, askCpf ? cpf : null);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      // The Asaas invoice: Pix, boleto or card. It comes back to /assinatura by the browser's back button.
      window.location.assign(r.data.url);
    });
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="Assinar o Plannu"
      description="Você escolhe Pix, boleto ou cartão na página de pagamento do Asaas."
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Voltar
          </Button>
          <Button variant="primary" type="submit" form="subscribe-form" loading={pending}>
            Ir para o pagamento
          </Button>
        </>
      }
    >
      <form id="subscribe-form" onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">Plano</legend>
          <ChoiceCard
            name="plan"
            icon={CalendarIcon}
            title="Mensal"
            description={`${formatBRL(PLANS.monthly.chargeCents)} por mês`}
            checked={plan === "monthly"}
            onSelect={() => setPlan("monthly")}
          />
          <ChoiceCard
            name="plan"
            icon={CalendarDaysIcon}
            title="Anual"
            tag={`Economize ${yearlySavingsPercent()}%`}
            description={`${formatBRL(PLANS.yearly.chargeCents)} por ano (${formatBRL(PLANS.yearly.monthlyCents)}/mês)`}
            checked={plan === "yearly"}
            onSelect={() => setPlan("yearly")}
          />
        </fieldset>
        {overview.status === "trialing" && overview.access === "full" && overview.trialEndsOn ? (
          <p className="text-[13.5px] text-ink-muted">A primeira cobrança vence em {brDate(overview.trialEndsOn)}, quando o teste termina.</p>
        ) : null}
        {askCpf ? (
          <TextField
            label="CPF do pagador"
            required
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            maxLength={14}
            value={cpf}
            onChange={(event) => {
              setCpf(formatCpf(event.target.value));
              setCpfError(null);
            }}
            error={cpfError}
            hint="O Asaas exige o CPF para emitir a cobrança. Não guardamos o número."
            className="mt-2"
          />
        ) : null}
      </form>
    </Dialog>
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
