"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Yel } from "@/components/brand/Yel";
import { ArrowUpRightIcon, LogOutIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { SELF_HOST_HREF } from "@/config/public-links";
import { signOutAction } from "@/server/auth-actions";
import type { BillingOverview } from "@/server/api/billing";
import { PaymentPanel } from "./pay/PaymentPanel";
import { PRODUCT_NAME } from "./pricing";

/**
 * The page of an account that never paid, shown right after the account is created and before the onboarding: no app menu,
 * one calm page to choose the plan and the way to pay. Around it only the ways out: sign out, the terms, the demo and
 * hosting it yourself.
 */
export function SubscribeFocus({ overview, holderName, demoHref, hint }: { overview: BillingOverview; holderName: string; demoHref: string | null; /** What the person was doing before (a payment that was not finished, for instance). */ hint?: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page text-ink">
      <header className="bg-nav text-nav-text">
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

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 py-8 sm:px-6 sm:py-12">
        <section aria-labelledby="focus-title" className="rounded-3xl border border-line bg-surface p-5 sm:p-8">
          <div className="flex items-center gap-4">
            <Yel pose="wave" size={64} />
            <div>
              <h1 id="focus-title" className="text-[24px] leading-tight font-semibold tracking-tight sm:text-[28px]">
                Falta só assinar para começar
              </h1>
              <p className="mt-1 text-[14.5px] text-ink-muted">Sua conta está pronta. O {PRODUCT_NAME} no nosso servidor é uma ajuda de custo mensal, e você cancela quando quiser.</p>
            </div>
          </div>
          {hint ? <p className="mt-4 rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">{hint}</p> : null}
          <div className="mt-6">
            <PaymentPanel overview={overview} holderName={holderName} />
          </div>
        </section>

        <nav aria-label="Outras opções" className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[14px]">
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
    </div>
  );
}
