import { useEffect, useState } from "react";
import { YelActor } from "@/components/brand/YelActor";
import type { MoveKind, WithdrawReason } from "@/domain/reserve";
import type { Reserve } from "@/server/api/reserve";
import { Confetti } from "@/components/wizard/Confetti";
import { ProgressBar } from "./ProgressBar";
import { conqueredText, nextStepText, reserveStatus, shortMoney } from "./status";

/** The reserve right before and right after a move, kept because the page refreshes underneath. */
export type Move = { kind: MoveKind; amount: number; reason: WithdrawReason | null; before: Reserve; after: Reserve; /** Milestone this move conquered; 0 when none. */ conquered: number };

export function moveOf(kind: MoveKind, amount: number, before: Reserve, reason: WithdrawReason | null = null): Move {
  const after = { ...before, current_cents: before.current_cents + (kind === "deposit" ? amount : -amount) };
  const { celebrating } = reserveStatus(after);
  // One that was already waiting before this move is celebrated by the page.
  return { kind, amount, reason, before, after, conquered: kind === "deposit" && celebrating > reserveStatus(before).reached ? celebrating : 0 };
}

/** What the move did. `summaryId` is the text read together with "Pronto". */
export function MoveResult({ move, summaryId }: { move: Move; summaryId: string }) {
  return move.kind === "deposit" ? <DepositResult move={move} summaryId={summaryId} /> : <WithdrawalResult move={move} summaryId={summaryId} />;
}

/** The coin lands, or the money comes out, about 600 ms after Yel appears; what follows starts right after it. */
const LANDING_MS = 900;

/** True once the first act of Yel is over. */
function useLanded(waits: boolean) {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => setLanded(true), LANDING_MS);
    return () => clearTimeout(timer);
  }, [waits]);
  return landed;
}

function DepositResult({ move: { amount, before, after, conquered }, summaryId }: { move: Move; summaryId: string }) {
  const landed = useLanded(conquered > 0);
  const target = after.plan.target_cents;
  const status = reserveStatus(after);
  const counted = useCountUp(amount);
  return (
    <div className="relative flex flex-col items-center text-center">
      {landed ? <Confetti origin="top-[70px] left-[calc(50%-14px)]" /> : null}
      <YelActor scene={landed ? "cheer" : "save"} size={132} />
      <div id={summaryId} className="num mt-5">
        <p className="text-[28px] leading-9 font-semibold tracking-tight text-ink">
          <span aria-hidden="true">{shortMoney(counted)} guardados</span>
          <span className="sr-only">{shortMoney(amount)} guardados</span>
        </p>
        {conquered ? <p className="yv-rise mt-1.5 text-[16px] font-semibold text-accent-text">{conqueredText(conquered, target)}</p> : null}
      </div>
      <ProgressBar percent={status.share * 100} from={reserveStatus(before).share * 100} className="mt-5 w-full" />
      <p className="num mt-3 text-[15px] font-semibold text-ink">{status.percent}% da sua reserva</p>
      {status.next ? <p className="num mt-0.5 text-[14.5px] text-ink-muted">{nextStepText(status, target)}</p> : null}
    </div>
  );
}

/** Yel takes the money and hands it over with a heart: using the reserve is good news too. */
function WithdrawalResult({ move: { after }, summaryId }: { move: Move; summaryId: string }) {
  const landed = useLanded(true);
  return (
    <div className="flex flex-col items-center pb-2 text-center">
      <YelActor scene={landed ? "care" : "withdraw"} size={132} />
      <div id={summaryId} className="num mt-5">
        <p className="text-[20px] leading-7 font-semibold tracking-tight text-balance text-ink">Tudo bem usar. É para isso que ela existe.</p>
        {after.current_cents > 0 ? (
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            Você ainda tem <strong className="font-semibold text-ink">{shortMoney(after.current_cents)}</strong> guardados.
          </p>
        ) : null}
      </div>
    </div>
  );
}

const COUNT_MS = 800;

/** Goes from zero to `cents` once, in whole reais when the amount is whole. */
function useCountUp(cents: number) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const unit = cents % 100 ? 1 : 100;
    let startedAt = 0;
    const step = (now: number) => {
      startedAt ||= now;
      const t = still ? 1 : Math.min(1, (now - startedAt) / COUNT_MS);
      setShown(t === 1 ? cents : Math.round((cents * (1 - (1 - t) ** 3)) / unit) * unit);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents]);
  return shown;
}
