import Link from "next/link";
import type { ReactNode } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { ChevronRightIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import type { IsoDate } from "@/domain/dates";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import type { Reserve } from "@/server/api/reserve";
import { ProgressBar } from "../reserve/ProgressBar";
import { linkedAccounts, MOOD_SCENES, reserveStatus, shortMoney } from "../reserve/status";
import { useReserveMove, useYelReaction } from "../reserve/useReserveMove";
import { BigValue, money } from "./values";

type View = { hidden: boolean; compact: boolean };
type Props = View & { reserve: Reserve; accounts: Account[]; today: IsoDate };

/** How the emergency reserve is going, in a low card. */
export function ReserveWidget({ reserve, accounts, today, ...view }: Props) {
  return (
    <section className={cx("flex min-w-0 flex-col justify-between rounded-3xl border border-line bg-surface", view.compact ? "px-4 py-3.5" : "px-5 py-4 sm:px-7 sm:py-5")}>
      <Progress reserve={reserve} accounts={accounts} today={today} {...view} />
    </section>
  );
}

const Title = ({ children }: { children: ReactNode }) => <h2 className="text-[15.5px] leading-6 font-semibold tracking-tight text-ink">{children}</h2>;

function Progress({ reserve, accounts, today, hidden, compact }: View & { reserve: Reserve; accounts: Account[]; today: IsoDate }) {
  const { shown, seen, open, dialog } = useReserveMove(reserve, accounts, today);
  const reaction = useYelReaction(shown.current_cents);
  const { mood, share, percent, next, celebrating } = reserveStatus(shown, seen);
  const short = (cents: number) => (hidden ? money(cents, true) : shortMoney(cents));
  return (
    <>
      <div className="flex items-center gap-3.5">
        <YelActor scene={celebrating ? "cheer" : (reaction ?? MOOD_SCENES[mood])} size={compact ? 52 : 64} />
        <div className="min-w-0 flex-1">
          <Title>
            <Link href="/reserva" className="inline-flex items-center gap-1 rounded-md hover:text-accent-text">
              Reserva de emergência
              <ChevronRightIcon aria-hidden="true" className="size-4 text-ink-subtle" />
            </Link>
          </Title>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[22px] leading-8 font-semibold tracking-tight whitespace-nowrap text-ink">
              <BigValue cents={shown.current_cents} hidden={hidden} />
            </span>
            <span className="num text-[14px] whitespace-nowrap text-ink-muted">de {short(shown.plan.target_cents)}</span>
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <ProgressBar percent={share * 100} thin className="flex-1" />
        <span className="num text-[13.5px] leading-5 font-semibold text-ink">{percent}%</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div className="num min-w-0 flex-1 basis-44 text-[13.5px] leading-5 text-ink-muted">
          {celebrating ? (
            <Link href="/reserva" className="inline-flex h-8 items-center rounded-full bg-accent-soft px-3.5 font-semibold text-accent-text hover:brightness-[.97] max-sm:h-10 dark:hover:brightness-115">
              Etapa conquistada!
            </Link>
          ) : next ? (
            <p>
              Próxima etapa <strong className="font-semibold text-ink">{short(next.cents)}</strong>
            </p>
          ) : (
            <p>Reserva completa</p>
          )}
        </div>
        {linkedAccounts(shown, accounts).length ? (
          <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
            <Button variant="primary" size="sm" onClick={() => open("deposit")}>
              Guardar
            </Button>
            <Button size="sm" onClick={() => open("withdrawal")}>
              Resgatar
            </Button>
          </div>
        ) : (
          // The page has the step that picks the accounts.
          <Link href="/reserva" className={buttonClasses("secondary", "sm", "max-sm:w-full")}>
            Escolher contas
          </Link>
        )}
      </div>
      {dialog}
    </>
  );
}
