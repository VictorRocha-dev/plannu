"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import type { PayMethod } from "@/server/api/billing";
import { ResultScreen } from "../ResultScreen";

// "Could not finish" is true in every case, also when the answer was lost and the charge may exist: the text of the API says which one.
const TITLE: Record<PayMethod, string> = {
  credit_card: "Não conseguimos concluir o pagamento",
  pix: "Não conseguimos gerar o Pix",
  boleto: "Não conseguimos gerar o boleto",
};

/**
 * The payment did not go through, over the whole screen. It is a modal dialog on top of the form (and not another page) so what the
 * person typed is still there on the way back; only the card is typed again. The reason never travels in the address.
 */
export function RefusedScreen({ method, reason, onBack, onSwitch }: { method: PayMethod; /** What the bank or the API said, in Portuguese. */ reason: string; onBack: () => void; /** Pay another way. */ onSwitch: (method: PayMethod) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const card = method === "credit_card";
  const other: PayMethod = method === "pix" ? "credit_card" : "pix";
  return (
    <dialog ref={ref} aria-label={TITLE[method]} onClose={onBack} className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-y-auto bg-page p-0">
      <ResultScreen
        scene="error"
        title={TITLE[method]}
        text={reason}
        actions={
          <>
            <Button variant="primary" size="lg" onClick={onBack}>
              Tentar de novo
            </Button>
            <Button size="lg" onClick={() => onSwitch(other)}>
              {other === "pix" ? "Pagar com Pix" : "Pagar com cartão"}
            </Button>
          </>
        }
      >
        {card ? <p className="mt-5 rounded-2xl bg-surface-muted px-4 py-3 text-[13.5px] leading-relaxed text-ink-muted">Por segurança, os dados do cartão foram apagados. Seu nome, CPF e plano continuam preenchidos.</p> : null}
      </ResultScreen>
    </dialog>
  );
}
