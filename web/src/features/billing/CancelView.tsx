"use client";

import { withBase } from "@/config/app-base";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { PageLogo } from "@/components/brand/Logo";
import { YelActor } from "@/components/brand/YelActor";
import { ArrowRightIcon, CalendarIcon, CheckIcon, CreditCardIcon, DownloadIcon, HeartIcon, LockIcon, type IconType } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Field";
import { Toaster } from "@/components/ui/Toaster";
import { DELETE_ACCOUNT_HREF, SELF_HOST_HREF } from "@/config/public-links";
import { brDate } from "@/domain/dates";
import { cx } from "@/lib/cx";
import { cancelSubscriptionAction } from "@/server/api/billing-actions";
import { CANCEL_REASONS, COMMENT_MAX, type CancelReason } from "./cancel";

/**
 * /assinatura/cancelar, alone on the screen: first "que pena" with an optional reason, then exactly what happens and when, and only
 * then the button that cancels. Keeping and canceling are equally easy to find on both steps.
 */
export function CancelView({ until }: { /** The last day of the paid period; null when there is none from today on. */ until: string | null }) {
  const [step, setStep] = useState<"why" | "confirm">("why");
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [canceling, cancel] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  const go = (next: "why" | "confirm") => {
    setStep(next);
    setError(null);
    // The new step is read from its title, and starts from the top on a phone.
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      heading.current?.focus({ preventScroll: true });
    });
  };

  const confirm = () =>
    cancel(async () => {
      setError(null);
      // The page itself turns into "Assinatura cancelada" when the action refreshes it.
      const r = await cancelSubscriptionAction({ reason, comment });
      if (!r.ok) setError(r.error);
    });

  const why = step === "why";
  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center overflow-hidden bg-page px-5 py-8 text-ink sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute -top-56 left-1/2 -z-10 size-[46rem] -translate-x-1/2 rounded-full bg-accent-soft opacity-70 blur-3xl" />
      <PageLogo height={40} />
      <main className="my-auto flex w-full max-w-xl flex-col items-center py-8">
        <YelActor scene={why ? (reason === "self_hosting" ? "explain" : "peek") : "sit"} size={150} />
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-center text-[27px] leading-tight font-semibold tracking-tight text-balance outline-none sm:text-[31px]">
          {why ? "Que pena ver você ir" : "Veja o que acontece ao cancelar"}
        </h1>
        <p className="mt-2.5 max-w-md text-center text-[15.5px] leading-relaxed text-pretty text-ink-muted">
          {why ? "Conta para a gente o que pesou? É opcional, e ajuda a melhorar o Plannu para quem fica." : "Nada é apagado, e você pode voltar quando quiser."}
        </p>

        {why ? (
          <>
            <Reasons value={reason} onChange={setReason} />
            {reason === "self_hosting" ? <SelfHosting /> : null}
            <TextAreaField
              className="mt-5 w-full"
              label={CANCEL_REASONS.find((r) => r.value === reason)?.ask ?? "Quer contar mais alguma coisa?"}
              aside={<span className="num text-[12.5px] text-ink-subtle">{comment.length > COMMENT_MAX - 100 ? `${comment.length}/${COMMENT_MAX}` : "Opcional"}</span>}
              hint="Quem cuida do Plannu lê todas as respostas. Elas chegam sem o seu nome."
              maxLength={COMMENT_MAX}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </>
        ) : (
          <WhatHappens until={until} />
        )}

        {error ? (
          <p role="alert" className="mt-5 w-full rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-medium text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
          <Link href="/assinatura" className={buttonClasses("secondary", "lg")}>
            Manter assinatura
          </Link>
          {why ? (
            <Button variant="primary" size="lg" iconEnd={ArrowRightIcon} onClick={() => go("confirm")}>
              Continuar
            </Button>
          ) : (
            <Button variant="danger" size="lg" loading={canceling} onClick={confirm}>
              Cancelar assinatura
            </Button>
          )}
        </div>
        {why ? null : (
          <>
            <button type="button" disabled={canceling} onClick={() => go("why")} className="mt-4 text-[14px] font-semibold text-ink-muted underline underline-offset-2 hover:text-ink focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Voltar
            </button>
            <DeleteToo />
          </>
        )}
      </main>
      <Toaster />
    </div>
  );
}

/** One reason at most, as chips: real radio inputs, and the chosen one can be cleared by choosing it again. */
function Reasons({ value, onChange }: { value: CancelReason | null; onChange: (value: CancelReason | null) => void }) {
  return (
    <fieldset className="mt-7 w-full">
      <legend className="sr-only">Motivo do cancelamento</legend>
      <div className="flex flex-wrap justify-center gap-2.5">
        {CANCEL_REASONS.map((r) => (
          <label
            key={r.value}
            className={cx(
              "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-surface px-4.5 text-[14.5px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
              value === r.value ? "border-ink bg-surface-muted shadow-[inset_0_0_0_1px_var(--yv-text)]" : "border-line hover:border-line-strong",
            )}
          >
            <input type="radio" name="cancel-reason" value={r.value} checked={value === r.value} onChange={() => onChange(r.value)} onClick={() => value === r.value && onChange(null)} className="sr-only" />
            {value === r.value ? <CheckIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
            {r.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SelfHosting() {
  return (
    <div className="yv-rise mt-5 w-full rounded-2xl bg-accent-soft p-5">
      <p className="text-[15px] font-semibold">Boa! É o mesmo Plannu, de graça, no seu servidor.</p>
      <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">Veja o passo a passo antes de cancelar e guarde uma cópia dos seus dados.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={SELF_HOST_HREF} target="_blank" className={buttonClasses("primary", "sm")}>
          Ver como hospedar
          <span className="sr-only"> (abre em nova aba)</span>
        </Link>
        <a href={withBase("/api/conta/exportar")} download className={buttonClasses("secondary", "sm")}>
          <DownloadIcon aria-hidden="true" className="size-[18px]" />
          Exportar meus dados
        </a>
      </div>
    </div>
  );
}

/** What canceling does, with real dates: every line here is a promise. */
export function WhatHappens({ until }: { until: string | null }) {
  return (
    <ol className="mt-7 grid w-full gap-5 rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <Moment icon={CreditCardIcon} title="Hoje">
        A assinatura é cancelada e não há novas cobranças.{until ? "" : " Um Pix ou boleto em aberto deixa de valer."}
      </Moment>
      {until ? (
        <Moment icon={CalendarIcon} title={`Até ${brDate(until)}`}>
          Você continua usando tudo, como agora. Esse período já está pago.
        </Moment>
      ) : null}
      <Moment icon={LockIcon} title={until ? `Depois de ${brDate(until)}` : "A partir de agora"}>
        Seus dados ficam guardados. Você continua vendo e exportando tudo, só não consegue adicionar nem alterar.
      </Moment>
      <Moment icon={HeartIcon} title="Se mudar de ideia">
        É só assinar de novo e tudo volta como estava.{until ? ` Até ${brDate(until)}, você volta sem pagar duas vezes: a próxima cobrança só vem nesse dia.` : ""}
      </Moment>
    </ol>
  );
}

function Moment({ icon: Glyph, title, children }: { icon: IconType; title: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-4">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
        <Glyph className="size-5" />
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="num text-[15px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[14.5px] leading-relaxed text-ink-muted">{children}</p>
      </div>
    </li>
  );
}

/** Canceling deletes nothing; this is the way for who wants that too. */
export function DeleteToo() {
  return (
    <p className="mt-7 max-w-md border-t border-line pt-5 text-center text-[13.5px] leading-relaxed text-ink-muted">
      Quer apagar tudo?{" "}
      <Link href={DELETE_ACCOUNT_HREF} className="font-semibold text-accent-text underline underline-offset-2 hover:no-underline">
        Quero também excluir minha conta
      </Link>
      . Os dados são excluídos 7 dias depois do pedido, e até lá dá para voltar atrás.
    </p>
  );
}
