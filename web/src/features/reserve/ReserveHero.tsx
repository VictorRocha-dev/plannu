import { useEffect, useRef, useTransition } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { PencilIcon } from "@/components/icons";
import { pageTitleClasses, panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Toaster";
import { formatAmount, formatBRL } from "@/domain/money";
import type { MoveKind } from "@/domain/reserve";
import { cx } from "@/lib/cx";
import { markCelebratedAction } from "@/server/api/reserve-actions";
import type { Reserve } from "@/server/api/reserve";
import { Confetti } from "@/components/wizard/Confetti";
import { MilestoneTrack } from "./MilestoneTrack";
import { ProgressBar } from "./ProgressBar";
import { conqueredText, MOOD_SCENES, nextStepText, reserveStatus } from "./status";
import { useYelReaction } from "./useReserveMove";

type Props = {
  reserve: Reserve;
  /** Milestone already celebrated in the dialog. */
  seen: number;
  /** False when no linked account can receive or give money. */
  canMove: boolean;
  onMove: (kind: MoveKind) => void;
  onEdit: () => void;
  onChooseAccounts: () => void;
  /** Coming back from the wizard, the focus goes to the title. */
  focusTitle: boolean;
};

/** Yel, the amount and the steps. A new milestone takes the place of the message and the buttons until "Continuar". */
export function ReserveHero({ reserve, seen, canMove, onMove, onEdit, onChooseAccounts, focusTitle }: Props) {
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const target = reserve.plan.target_cents;
  const status = reserveStatus(reserve, seen);
  const { milestones, mood, share, percent, next, celebrating } = status;
  const reaction = useYelReaction(reserve.current_cents);

  useEffect(() => {
    if (focusTitle) title.current?.focus();
  }, [focusTitle]);

  const acknowledge = () =>
    start(async () => {
      const r = await markCelebratedAction(celebrating);
      if (!r.ok) notify.error(r.error);
    });

  // One element for every state, so the focus stays on it when the celebration ends.
  const main = celebrating ? { label: "Continuar", onClick: acknowledge } : canMove ? { label: "Guardar", onClick: () => onMove("deposit") } : { label: "Escolher contas", onClick: onChooseAccounts };
  const canWithdraw = !celebrating && canMove;

  return (
    <section className={cx(panelClasses, "relative")}>
      {celebrating ? <Confetti key={celebrating} /> : null}
      <header className="flex items-center justify-between gap-3">
        <h1 ref={title} tabIndex={-1} className={cx(pageTitleClasses, "min-w-0 outline-none")}>
          Reserva de emergência
        </h1>
        <Button variant="ghost" size="sm" icon={PencilIcon} className="-mr-2" onClick={onEdit}>
          <span>
            Editar<span className="max-sm:sr-only"> plano</span>
          </span>
        </Button>
      </header>

      <div className="mt-3 flex flex-col items-center gap-4 md:flex-row md:gap-8">
        <YelActor scene={celebrating ? "cheer" : (reaction ?? MOOD_SCENES[mood])} size={150} />
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 text-center md:text-left">
              <p className="num text-[34px] leading-11 font-semibold tracking-tight text-ink sm:text-[42px] sm:leading-[52px]">
                <span className="mr-2 text-[18px] font-normal text-ink-muted">R$</span>
                {formatAmount(reserve.current_cents)}
              </p>
              <p className="num text-[15px] text-ink-muted">de {formatBRL(target)}</p>
              <p role="status" className={cx("num mt-2 min-h-6 leading-6 font-semibold", celebrating ? "text-[17px] text-accent-text" : "text-[15px] text-ink")}>
                {celebrating ? conqueredText(celebrating, target) : nextStepText(status, target)}
              </p>
            </div>
            <div className={cx("grid shrink-0 gap-2.5 md:flex", canWithdraw && "grid-cols-2")}>
              <Button variant="primary" size="lg" aria-busy={pending} onClick={pending ? undefined : main.onClick}>
                {main.label}
              </Button>
              {canWithdraw ? (
                <Button size="lg" onClick={() => onMove("withdrawal")}>
                  Resgatar
                </Button>
              ) : null}
            </div>
          </div>
          <ProgressBar percent={share * 100} className="mt-5" />
          <p className="num mt-2 text-[14.5px] font-semibold text-ink">{next ? `${percent}% da sua reserva` : "Reserva completa"}</p>
        </div>
      </div>

      <div className="mt-6 border-t border-line pt-5">
        <MilestoneTrack milestones={milestones} share={next?.share ?? 0} />
      </div>
    </section>
  );
}
