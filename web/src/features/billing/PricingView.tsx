"use client";

import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { CheckIcon, ChevronDownIcon, InfoIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatBRL } from "@/domain/money";
import { PLANS, PRODUCT_NAME, TRIAL_DAYS, yearlySavingsCents, yearlySavingsPercent, type PlanId } from "./pricing";

const INCLUDED = [
  "Contas, cartões e faturas",
  "Lançamentos, parcelas e contas fixas",
  "Orçamento por partes da renda",
  "Reserva de emergência com rendimento",
  "Investimentos e carteira",
  "Importação de extratos OFX e CSV",
  "Importação de investimentos da B3",
  "Relatórios, agenda e exportação em CSV",
];

const FAQ = [
  {
    q: "Como funciona o teste grátis?",
    a: `Você usa o ${PRODUCT_NAME} completo por ${TRIAL_DAYS} dias, sem informar cartão. Se assinar durante o teste, a primeira cobrança vence só quando ele termina.`,
  },
  {
    q: "Posso cancelar quando quiser?",
    a: "Sim, em Assinatura, a qualquer momento e sem multa. Você continua usando até o fim do período já pago. Depois disso, seus dados ficam disponíveis para consulta, em modo somente leitura.",
  },
  {
    q: "Tem reembolso?",
    a: "Sim. Se pedir em até 7 dias depois do pagamento, devolvemos o valor integral, no mensal e no anual.",
  },
  {
    q: "Quais são as formas de pagamento?",
    a: "Pix, boleto ou cartão de crédito. O pagamento é feito na página segura do Asaas, nosso parceiro de cobrança. No anual, o valor é cobrado de uma vez.",
  },
  {
    q: "Já conecta com o meu banco?",
    a: "Ainda não: o Open Finance está nos planos. Por enquanto, você importa extratos OFX ou CSV do seu banco e as notas de investimento da B3.",
  },
];

/** /precos: the single plan, monthly or yearly, what it includes and the common questions. */
export function PricingView() {
  const [plan, setPlan] = useState<PlanId>("yearly");
  const savings = yearlySavingsPercent();
  const chosen = PLANS[plan];

  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="bg-nav">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
          <Link href="/" aria-label={`${PRODUCT_NAME}, início`} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            <Logo height={40} />
          </Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-[14.5px] font-semibold text-nav-text hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-white">
            Entrar
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-14">
        <div className="max-w-2xl">
          <h1 className="text-[30px] leading-tight font-semibold tracking-tight sm:text-[38px]">Um plano, com tudo do {PRODUCT_NAME}.</h1>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-muted">
            Comece com {TRIAL_DAYS} dias grátis, sem cartão. Depois, escolha pagar por mês ou por ano.
          </p>
        </div>

        <div className="mt-9 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <section aria-labelledby="plan-title" className="rounded-3xl border border-line bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="plan-title" className="text-[18px] font-semibold tracking-tight">
                {PRODUCT_NAME}
              </h2>
              <SegmentedControl
                label="Forma de cobrança"
                value={plan}
                onChange={setPlan}
                size="sm"
                options={[
                  { value: "monthly", label: "Mensal" },
                  { value: "yearly", label: "Anual", leading: <span className="sr-only">economize {savings}%,</span> },
                ]}
              />
            </div>

            <div className="mt-7" aria-live="polite">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="num text-[44px] leading-none font-semibold tracking-tight">{formatBRL(chosen.monthlyCents)}</span>
                <span className="text-[16px] text-ink-muted">/mês</span>
              </p>
              {plan === "yearly" ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <p className="text-[14.5px] text-ink-muted">
                    {formatBRL(PLANS.yearly.chargeCents)} cobrados uma vez por ano
                  </p>
                  <Tag tone="accent">
                    Economize {savings}% ({formatBRL(yearlySavingsCents())} por ano)
                  </Tag>
                </div>
              ) : (
                <p className="mt-3 text-[14.5px] text-ink-muted">
                  Cobrado todo mês. No anual, sai por {formatBRL(PLANS.yearly.monthlyCents)}/mês.
                </p>
              )}
            </div>

            <Link href="/login" className={buttonClasses("primary", "lg", "mt-8 w-full")}>
              Começar {TRIAL_DAYS} dias grátis
            </Link>
            <p className="mt-3 text-center text-[13px] text-ink-subtle">Sem cartão para começar. Pix, boleto ou cartão quando assinar.</p>
          </section>

          <section aria-labelledby="included-title" className="rounded-3xl border border-line bg-surface p-6 sm:p-8">
            <h2 id="included-title" className="text-[18px] font-semibold tracking-tight">
              O que está incluído
            </h2>
            <p className="mt-1 text-[14.5px] text-ink-muted">Tudo o que existe no app, sem limite de contas ou lançamentos.</p>
            <ul className="mt-5 grid gap-3">
              {INCLUDED.map((item) => (
                <li key={item} className="flex items-start gap-3 text-[15px]">
                  <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
                    <CheckIcon className="size-3.5" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-6 flex items-start gap-2.5 rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">
              <InfoIcon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              Ainda sem Open Finance: os dados entram por lançamento, importação de extrato ou da B3.
            </p>
          </section>
        </div>

        <section aria-labelledby="faq-title" className="mt-12 max-w-3xl">
          <h2 id="faq-title" className="text-[22px] font-semibold tracking-tight">
            Perguntas frequentes
          </h2>
          <div className="mt-4 divide-y divide-line rounded-3xl border border-line bg-surface">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group px-5 sm:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15.5px] font-semibold rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-5 text-[14.5px] leading-relaxed text-ink-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
