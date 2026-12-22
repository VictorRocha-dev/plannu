"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { brDate } from "@/domain/dates";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import type { BillingOverview } from "@/server/api/billing";
import { BRAND_LABEL, brandNamed } from "./card";
import { METHOD_NAME, planText } from "./labels";
import { CardBrandMark } from "./pay/CardBrandMark";
import { PixIcon } from "./pay/icons";
import { ResultScreen } from "./ResultScreen";
import { POLL_EVERY_MS, successState } from "./success";

const TEXTS = {
  active: { title: "Pagamento confirmado. Obrigado!", text: "Sua ajuda mantém o servidor do Plannu no ar. Está tudo liberado para você usar." },
  scheduled: { title: "Que bom ter você de volta!", text: "Sua assinatura continua. Nada foi cobrado agora: a próxima cobrança só vem quando terminar o período que você já pagou." },
  confirming: { title: "Estamos confirmando o seu pagamento", text: "Costuma levar poucos segundos. Esta tela atualiza sozinha assim que o pagamento for confirmado." },
  late: { title: "A confirmação está demorando", text: "Um boleto pode levar até 3 dias úteis para compensar. Pode sair desta tela: a assinatura é liberada assim que o pagamento for confirmado." },
} as const;

/** /assinatura/sucesso: Yel celebrates when the subscription is really active, otherwise says it is being confirmed and asks again by itself. */
export function SuccessView({ overview }: { overview: BillingOverview }) {
  const router = useRouter();
  const [polls, setPolls] = useState(0);
  const state = successState(overview, polls);
  const done = state === "active" || state === "scheduled";
  const celebrated = useRef(false);

  // Asks the server again while waiting: the page is a server component, so a refresh re-reads the subscription.
  useEffect(() => {
    if (state !== "confirming") return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      setPolls((n) => n + 1);
      router.refresh();
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [state, router]);

  // The same sound and vibration as the reserve (and its "Sons" setting). Browsers may keep it silent until the person has touched the page.
  useEffect(() => {
    if (!done || celebrated.current) return;
    celebrated.current = true;
    primeFeedback();
    playFeedback("created");
  }, [done]);

  const { title, text } = TEXTS[state];
  return (
    <ResultScreen
      scene={done ? "success" : "waiting"}
      celebrate={done}
      title={title}
      text={text}
      actions={
        <>
          <Link href="/" className={buttonClasses("primary", "lg")}>
            Ir para o app
          </Link>
          {done ? null : (
            <Link href="/assinatura" className={buttonClasses("secondary", "lg")}>
              Ver assinatura
            </Link>
          )}
        </>
      }
    >
      {done ? <Receipt overview={overview} /> : null}
    </ResultScreen>
  );
}

function Receipt({ overview: o }: { overview: BillingOverview }) {
  return (
    <dl className="mt-6 grid w-full divide-y divide-line rounded-2xl border border-line bg-surface px-5 text-[14.5px]">
      {o.plan ? <Row label="Plano">{planText(o.plan)}</Row> : null}
      {o.method ? (
        <Row label="Forma de pagamento">
          <PaidWith overview={o} />
        </Row>
      ) : null}
      {o.nextCharge || o.periodEndsOn ? <Row label="Próxima cobrança">{brDate(o.nextCharge?.date ?? o.periodEndsOn ?? "")}</Row> : null}
    </dl>
  );
}

function PaidWith({ overview: { card, method } }: { overview: BillingOverview }) {
  if (card) {
    const brand = brandNamed(card.brand);
    return (
      <>
        <CardBrandMark brand={brand} decorative className="h-5 w-[31.7px]" />
        <span className={brand === "unknown" ? undefined : "sr-only"}>{BRAND_LABEL[brand]}</span> final {card.last4}
      </>
    );
  }
  return (
    <>
      {method === "pix" ? <PixIcon aria-hidden="true" variant="bold" className="size-[18px]" /> : null}
      {method ? METHOD_NAME[method] : null}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="num flex items-center gap-2 font-semibold">{children}</dd>
    </div>
  );
}
