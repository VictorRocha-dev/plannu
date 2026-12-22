"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { YelScene } from "@/components/brand/YelScene";
import { DownloadIcon, HistoryIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import type { PendingPayment } from "@/server/api/billing";
import { countdownOf, momentLabel, type TimeLeft } from "../countdown";
import { CopyCode } from "./CopyCode";

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" });

/** The last minutes of a code are worth a warning colour. */
const HURRY_SECONDS = 5 * 60;

/** The time left until `iso`, ticking once a second. Null until mounted, so the server and the first paint agree. */
function useTimeLeft(iso: string | null): (TimeLeft & { hurry: boolean }) | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [iso]);
  if (!iso || now === null) return null;
  const seconds = (new Date(iso).getTime() - now) / 1000;
  return { ...countdownOf(seconds), hurry: seconds < HURRY_SECONDS };
}

type Props = {
  payment: PendingPayment;
  /** Back to the form, to pay another way. */
  onChoose: () => void;
  /** Asks for the code of this same charge again. */
  onRenew: () => Promise<void>;
};

/** A payment already asked for: the way to pay it, and a calm waiting state. The parent polls and moves on when it is paid. */
export function Pending({ payment, onChoose, onRenew }: Props) {
  if (payment.method === "credit_card") return <AnalysisView onChoose={onChoose} />;
  if (payment.method === "boleto") return payment.boleto ? <BoletoView payment={payment} boleto={payment.boleto} onChoose={onChoose} /> : <NoCode what="o boleto" onChoose={onChoose} onRenew={onRenew} />;
  return payment.pix ? <PixView payment={payment} pix={payment.pix} onChoose={onChoose} onRenew={onRenew} /> : <NoCode what="o código do Pix" onChoose={onChoose} onRenew={onRenew} />;
}

function OtherWay({ onChoose, className }: { onChoose: () => void; className?: string }) {
  return (
    <button type="button" onClick={onChoose} className={cx("text-[14px] font-semibold text-accent-text underline underline-offset-2 hover:no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus", className)}>
      Trocar a forma de pagamento
    </button>
  );
}

function RenewButton({ onRenew, children }: { onRenew: () => Promise<void>; children: ReactNode }) {
  const [asking, ask] = useTransition();
  return (
    <Button variant="primary" size="lg" loading={asking} onClick={() => ask(onRenew)} className="w-full max-w-sm">
      {children}
    </Button>
  );
}

function PixView({ payment, pix, onChoose, onRenew }: Props & { pix: NonNullable<PendingPayment["pix"]> }) {
  const left = useTimeLeft(pix.expiresAt);
  if (left?.over) {
    return (
      <div className="grid justify-items-center gap-4 text-center" data-testid="pix-expired">
        <YelScene variant="error" size={140} />
        <div role="status">
          <h2 className="text-[20px] font-semibold tracking-tight">Este código do Pix expirou</h2>
          <p className="mt-1.5 max-w-sm text-[14.5px] leading-relaxed text-ink-muted">Ele não pode mais ser pago. Gere um novo para continuar. Se você já pagou, espere um instante: esta tela avança sozinha.</p>
        </div>
        <RenewButton onRenew={onRenew}>Gerar um novo código</RenewButton>
        <OtherWay onChoose={onChoose} />
      </div>
    );
  }
  return (
    <div className="grid justify-items-center gap-4 text-center" data-testid="pix-pending">
      <div>
        <p className="num text-[30px] leading-none font-semibold tracking-tight">{formatBRL(payment.cents)}</p>
        <p className="mx-auto mt-2.5 max-w-sm text-[14.5px] leading-relaxed text-ink-muted">Abra o app do seu banco, escolha Pix e leia o QR Code ou cole o código.</p>
      </div>
      {/* A data URL made by the API: the image is not a file next/image can optimize. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`data:image/png;base64,${pix.qrCodePng}`} alt="QR Code do Pix" width={208} height={208} className="size-52 rounded-2xl border border-line bg-white p-2" />
      {pix.expiresAt ? (
        <div className={cx("flex items-center gap-3 rounded-2xl px-4 py-2.5 text-left", left && !left.far && left.hurry ? "bg-signal-soft text-signal-text" : "bg-surface-muted")}>
          <HistoryIcon aria-hidden="true" className="size-5 shrink-0" />
          <div>
            <p className="text-[14px]" role="timer" aria-live="off">
              {left && !left.far ? "Este código expira em " : "Este código vale por mais "}
              <span className="num inline-block min-w-[2.6em] font-semibold">{left?.text ?? "…"}</span>
            </p>
            <p className="num text-[12.5px] opacity-80">Até {momentLabel(pix.expiresAt)}</p>
          </div>
        </div>
      ) : null}
      <div className="grid w-full max-w-sm gap-2.5">
        <input readOnly value={pix.copyPaste} aria-label="Código do Pix" onFocus={(e) => e.currentTarget.select()} className="h-11 w-full min-w-0 truncate rounded-xl border border-line bg-surface-muted px-3.5 font-mono text-[12.5px] text-ink-muted focus-visible:outline-2 focus-visible:outline-focus" />
        <CopyCode variant="primary" code={pix.copyPaste} label="Copiar código do Pix" copied="Código copiado" next="Agora é só colar no app do seu banco." className="w-full" />
      </div>
      <p className="flex items-center gap-2 text-left text-[13.5px] text-ink-muted" role="status">
        <YelActor scene="sit" size={64} className="h-14 w-[4.5rem] shrink-0" />
        Esperando o pagamento. Esta tela avança sozinha.
      </p>
      <OtherWay onChoose={onChoose} />
    </div>
  );
}

function BoletoView({ payment, boleto, onChoose }: Omit<Props, "onRenew"> & { boleto: NonNullable<PendingPayment["boleto"]> }) {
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
      <div className="flex flex-col gap-2.5 xl:flex-row">
        <CopyCode variant="primary" code={boleto.digitableLine} label="Copiar linha digitável" copied="Linha copiada" next="Agora é só colar no app do seu banco." className="flex-1 max-xl:h-12 max-xl:flex-none" />
        {boleto.pdfUrl ? (
          <a href={boleto.pdfUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "lg", "flex-1 max-xl:flex-none")}>
            <DownloadIcon aria-hidden="true" className="size-5" />
            Baixar em PDF
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
        ) : null}
      </div>
      <p className="text-[13.5px] leading-relaxed text-ink-muted" role="status">
        O banco leva até 3 dias úteis para avisar que o boleto foi pago. Assim que o aviso chegar, esta tela avança sozinha e o seu acesso é liberado. Se quiser entrar já, Pix e cartão confirmam na hora.
      </p>
      <OtherWay onChoose={onChoose} className="justify-self-start" />
    </div>
  );
}

/** The card was sent and the bank has not decided: nothing to pay or copy, only to wait. */
function AnalysisView({ onChoose }: { onChoose: () => void }) {
  return (
    <div className="grid justify-items-center gap-4 text-center" data-testid="card-analysis">
      <YelScene variant="waiting" size={140} />
      <div role="status">
        <h2 className="text-[20px] font-semibold tracking-tight">Estamos analisando o pagamento</h2>
        <p className="mt-1.5 max-w-sm text-[14.5px] leading-relaxed text-ink-muted">O cartão foi enviado e falta a confirmação. Esta tela avança sozinha, e você também pode sair e voltar depois.</p>
      </div>
      <OtherWay onChoose={onChoose} />
    </div>
  );
}

/** The charge exists and its code could not be read now. */
function NoCode({ what, onChoose, onRenew }: { what: string; onChoose: () => void; onRenew: () => Promise<void> }) {
  return (
    <div className="grid justify-items-center gap-4 text-center" data-testid="no-code">
      <YelScene variant="error" size={140} />
      <div role="status">
        <h2 className="text-[20px] font-semibold tracking-tight">Não conseguimos mostrar {what}</h2>
        <p className="mt-1.5 max-w-sm text-[14.5px] leading-relaxed text-ink-muted">A cobrança foi criada, só falta carregar. Tente de novo em instantes.</p>
      </div>
      <RenewButton onRenew={onRenew}>Tentar de novo</RenewButton>
      <OtherWay onChoose={onChoose} />
    </div>
  );
}
