"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { YelScene } from "@/components/brand/YelScene";
import { pageClasses, panelClasses } from "@/components/layout/Page";
import { buttonClasses } from "@/components/ui/Button";
import { Confetti } from "@/components/wizard/Confetti";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import type { BillingOverview } from "@/server/billing/service";
import { POLL_EVERY_MS, successState } from "./success";

const TEXTS = {
  active: {
    title: "Pagamento confirmado. Obrigado!",
    text: "Sua ajuda mantém o servidor do Plannu no ar. Sua assinatura está ativa e tudo continua liberado.",
  },
  confirming: {
    title: "Estamos confirmando o seu pagamento",
    text: "Pix costuma confirmar em segundos. Esta tela atualiza sozinha assim que o pagamento for confirmado.",
  },
  late: {
    title: "A confirmação está demorando",
    text: "Boleto pode levar até 3 dias úteis para compensar. Você pode sair desta tela: a assinatura ativa assim que o pagamento for confirmado.",
  },
} as const;

/** /assinatura/sucesso: Yel celebrates when the subscription is really active, otherwise says it is being confirmed and asks again by itself. */
export function SuccessView({ status }: { status: BillingOverview["status"] }) {
  const router = useRouter();
  const [polls, setPolls] = useState(0);
  const state = successState(status, polls);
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
    if (state !== "active" || celebrated.current) return;
    celebrated.current = true;
    primeFeedback();
    playFeedback("created");
  }, [state]);

  const { title, text } = TEXTS[state];
  return (
    <div className={pageClasses}>
      <section className={`${panelClasses} relative mx-auto flex max-w-xl flex-col items-center text-center`}>
        {state === "active" ? <Confetti origin="top-[110px] left-1/2" /> : null}
        <YelScene variant={state === "active" ? "success" : "waiting"} size={190} />
        <div role="status" aria-live="polite" className="mt-3">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-ink-muted">{text}</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/" className={buttonClasses("primary")}>
            Voltar para o app
          </Link>
          {state === "active" ? null : (
            <Link href="/assinatura" className={buttonClasses("secondary")}>
              Ver assinatura
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
