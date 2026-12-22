"use client";

import { useEffect, useState } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { CopyIcon, DownloadIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { formatBRL } from "@/domain/money";
import type { PendingPayment } from "@/server/api/billing";

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" });

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify.success(`${what} copiado`);
  } catch {
    notify.error("Não foi possível copiar. Selecione o texto e copie à mão.");
  }
}

/** Minutes and seconds left until `iso`, ticking once a second. Empty until mounted, so the server and the first paint agree. */
function useCountdown(iso: string | null): { text: string; over: boolean } | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [iso]);
  if (!iso) return null;
  if (now === null) return { over: false, text: "--:--" };
  const left = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  return { over: left === 0, text: `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` };
}

/** A Pix or a boleto already asked for: the way to pay it, and a calm waiting state. The parent polls and moves on when it is paid. */
export function Pending({ payment, onChoose }: { payment: PendingPayment; onChoose: () => void }) {
  return payment.method === "boleto" && payment.boleto ? <BoletoView payment={payment} boleto={payment.boleto} onChoose={onChoose} /> : <PixView payment={payment} onChoose={onChoose} />;
}

function PixView({ payment, onChoose }: { payment: PendingPayment; onChoose: () => void }) {
  const pix = payment.pix;
  const left = useCountdown(pix?.expiresAt ?? null);
  const expired = left?.over ?? false;
  return (
    <div className="grid justify-items-center gap-4 text-center" data-testid="pix-pending">
      <p className="text-[15px] text-ink-muted">Abra o app do seu banco, escolha Pix e leia o código ou cole o texto. Valor: <span className="num font-semibold text-ink">{formatBRL(payment.cents)}</span>.</p>
      {pix && !expired ? (
        <>
          {/* A data URL made by the API: the image is not a file next/image can optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${pix.qrCodePng}`} alt="QR Code do Pix" width={208} height={208} className="size-52 rounded-2xl border border-line bg-white p-2" />
          <p className="text-[13.5px] text-ink-muted" role="timer" aria-live="off">Vale por mais <span className="num font-semibold text-ink">{left?.text}</span></p>
          <Button variant="secondary" icon={CopyIcon} onClick={() => copy(pix.copyPaste, "Código Pix")} className="w-full max-w-xs">
            Copiar código do Pix
          </Button>
          <p className="flex items-center gap-2 text-[13.5px] text-ink-muted" role="status">
            <YelActor scene="sit" size={64} className="h-14 w-[4.5rem] shrink-0" />
            Esperando o pagamento. Esta tela avança sozinha.
          </p>
        </>
      ) : (
        <p role="status" className="rounded-2xl bg-signal-soft px-4 py-3 text-[14px] text-signal-text">O tempo desse Pix acabou. Gere um novo para pagar.</p>
      )}
      <button type="button" onClick={onChoose} className="text-[14px] font-semibold text-accent-text underline underline-offset-2 hover:no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        {expired ? "Gerar um novo Pix" : "Trocar a forma de pagamento"}
      </button>
    </div>
  );
}

function BoletoView({ payment, boleto, onChoose }: { payment: PendingPayment; boleto: NonNullable<PendingPayment["boleto"]>; onChoose: () => void }) {
  return (
    <div className="grid gap-4" data-testid="boleto-pending">
      <p className="text-[15px] text-ink-muted">Seu boleto de <span className="num font-semibold text-ink">{formatBRL(payment.cents)}</span> vence em {date(payment.dueDate)}.</p>
      <div className="rounded-2xl bg-surface-muted p-4">
        <p className="text-[12.5px] font-semibold text-ink-muted">Linha digitável</p>
        <p className="num mt-1.5 flex flex-wrap gap-x-2 gap-y-1 text-[15px]">
          {boleto.digitableLine.split(" ").map((group, i) => (
            // Each group stays whole: a long number never breaks a digit onto the next line.
            <span key={i} className="whitespace-nowrap">
              {group}
            </span>
          ))}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="secondary" icon={CopyIcon} onClick={() => copy(boleto.digitableLine, "Linha digitável")} className="flex-1">
          Copiar linha digitável
        </Button>
        {boleto.pdfUrl ? (
          <a href={boleto.pdfUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "md", "flex-1")}>
            <DownloadIcon aria-hidden="true" className="size-5" />
            Baixar o boleto em PDF
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
        ) : null}
      </div>
      <p className="text-[13.5px] leading-relaxed text-ink-muted" role="status">
        O banco leva até 3 dias úteis para avisar que o boleto foi pago. Assim que o aviso chegar, esta tela avança sozinha e o seu acesso é liberado. Se quiser entrar já, Pix e cartão confirmam na hora.
      </p>
      <button type="button" onClick={onChoose} className="justify-self-start text-[14px] font-semibold text-accent-text underline underline-offset-2 hover:no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        Trocar a forma de pagamento
      </button>
    </div>
  );
}
