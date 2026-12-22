"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { YelActor, type YelScene } from "@/components/brand/YelActor";
import { ArrowUpRightIcon, CheckIcon, LogOutIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { Toaster } from "@/components/ui/Toaster";
import { formatBRL } from "@/domain/money";
import { SELF_HOST_HREF } from "@/config/public-links";
import { signOutAction } from "@/server/auth-actions";
import type { BillingOverview } from "@/server/api/billing";
import { PaymentPanel } from "./pay/PaymentPanel";
import { PLANS, PRODUCT_NAME, type PlanId } from "./pricing";

const INCLUDED = [
  "O servidor e o banco de dados que guardam as suas contas, com cópias de segurança",
  "O envio dos e-mails de acesso",
  "A manutenção e a evolução do app, que é de código aberto",
];

/**
 * The page of an account that never paid, shown right after the account is created and before the onboarding: no app menu, one
 * calm card. On wide screens it has two sides, like the onboarding: Yel with what the plan includes and the price of what is
 * chosen, then the plan, the way to pay and the form. On a phone the first side is a slim header. Around it only the ways out:
 * sign out, the terms, the demo and hosting it yourself.
 */
export function SubscribeFocus({ overview, holderName, demoHref, hint }: { overview: BillingOverview; holderName: string; demoHref: string | null; /** What the person was doing before (a payment that was not finished, for instance). */ hint?: string }) {
  const [state, setState] = useState<{ plan: PlanId; waiting: boolean }>({ plan: overview.pending?.plan ?? "monthly", waiting: overview.pending !== null });
  const follow = useCallback((next: { plan: PlanId; waiting: boolean }) => setState((now) => (now.plan === next.plan && now.waiting === next.waiting ? now : next)), []);
  const offer = overview.plans.find((o) => o.id === state.plan);
  const price = offer ?? { ...PLANS[state.plan], savingsPercent: 0 };
  const scene: YelScene = state.waiting ? "sit" : "wave";
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-page text-ink">
      {/* A quiet echo of the login's panel: a soft orange glow behind the card. */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 -z-0 size-[44rem] -translate-x-1/2 rounded-full bg-accent-soft opacity-70 blur-3xl" />
      <header className="relative z-10 bg-nav text-nav-text">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
          <Logo height={42} />
          <form action={signOutAction}>
            <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-[14.5px] font-semibold text-nav-text hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-white">
              <LogOutIcon aria-hidden="true" className="size-5" />
              Sair
            </button>
          </form>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">
        <section aria-labelledby="focus-title" className="grid overflow-hidden rounded-3xl border border-line bg-surface shadow-soft lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="bg-accent-soft p-5 sm:p-7 lg:flex lg:flex-col lg:p-9">
            <div className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-5">
              <YelActor scene={scene} size={190} className="h-[72px] w-[90px] shrink-0 lg:h-[170px] lg:w-[212px]" />
              <div>
                <h1 id="focus-title" className="text-[22px] leading-tight font-semibold tracking-tight sm:text-[26px] lg:text-[30px]">
                  Falta só assinar para começar
                </h1>
                <p className="mt-2 text-[14.5px] leading-relaxed text-ink-muted lg:mt-3">Sua conta está pronta. O {PRODUCT_NAME} no nosso servidor é uma ajuda de custo, e você cancela quando quiser.</p>
              </div>
            </div>
            {hint ? <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-[14px] text-ink-muted">{hint}</p> : null}
            <div className="hidden lg:mt-8 lg:block">
              <p className="text-[13px] font-semibold text-ink-muted">Seu plano</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2" aria-live="polite">
                <span className="num text-[40px] leading-none font-semibold tracking-tight">{formatBRL(price.monthlyCents)}</span>
                <span className="text-[15px] text-ink-muted">por mês</span>
              </p>
              {price.months > 1 ? <p className="mt-1 text-[14px] text-ink-muted">Cobrado {formatBRL(price.chargeCents)} por ano{price.savingsPercent > 0 ? `, ${price.savingsPercent}% mais barato que o mensal` : ""}.</p> : null}
              <h2 className="mt-7 text-[14px] font-semibold">O que o valor paga</h2>
              <ul className="mt-3 grid gap-2.5">
                {INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[14.5px]">
                    <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-surface text-accent-text">
                      <CheckIcon className="size-3.5" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="p-5 sm:p-7 lg:p-9">
            <PaymentPanel overview={overview} holderName={holderName} onState={follow} />
          </div>
        </section>

        <nav aria-label="Outras opções" className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[14px]">
          <Link href={SELF_HOST_HREF} className={buttonClasses("ghost", "sm")}>
            Hospedar por conta própria
          </Link>
          {demoHref ? (
            <a href={demoHref} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
              Ver a demonstração
              <ArrowUpRightIcon aria-hidden="true" className="size-4" />
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
          ) : null}
          <Link href="/termos" className={buttonClasses("ghost", "sm")}>
            Termos
          </Link>
        </nav>
      </main>
      {/* The app shell brings the notices, and this page has no shell. */}
      <Toaster />
    </div>
  );
}
