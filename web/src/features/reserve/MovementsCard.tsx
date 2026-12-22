import Link from "next/link";
import { useState } from "react";
import { YelActor } from "@/components/brand/YelActor";
import { Block } from "@/components/common/Card";
import { detailLinkClasses } from "@/components/common/Registry";
import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronDownIcon, ChevronUpIcon, HandCoinsIcon, PiggyBankIcon, TrendingUpIcon, type IconType } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { monthLabel, monthOf, type YearMonth } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import type { ReserveMovement } from "@/server/api/reserve";
import { REASONS } from "./reasons";

const PREVIEW = 6;

type Props = {
  movements: ReserveMovement[];
  account?: Account;
  /** Part of the reserve is outside the accounts, so the balances here do not add up to it. */
  hasExtra: boolean;
};

/** Money in and out of the reserve, newest first, month by month. */
export function MovementsCard({ movements, account, hasExtra }: Props) {
  const [all, setAll] = useState(false);
  const months = byMonth(all ? movements : movements.slice(0, PREVIEW));
  return (
    <Block
      title="Movimentações da reserva"
      actions={
        account && movements.length ? (
          <Link href={`/lancamentos?origem=a${account.id}`} className={cx(detailLinkClasses, "-my-2 flex min-h-10 items-center text-right")}>
            Ver lançamentos
          </Link>
        ) : null
      }
    >
      {months.length ? (
        <div className="flex flex-col gap-5">
          {hasExtra ? <p className="-mt-2 text-[13.5px] text-ink-muted">O saldo não inclui o valor guardado fora das contas.</p> : null}
          {months.map(({ month, items }) => (
            <section key={month}>
              <h3 className="text-[13.5px] font-medium text-ink-muted">{monthLabel(month)}</h3>
              <ul className="mt-1 divide-line lg:divide-y">
                {items.map((m) => (
                  <MovementRow key={m.id} movement={m} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center py-6 text-center">
          <YelActor scene="box" size={96} />
          <p className="mt-4 text-[15.5px] font-semibold text-ink">Nada por aqui ainda</p>
          <p className="mt-1 text-[14.5px] text-ink-muted">O que você guardar ou resgatar aparece nesta lista.</p>
        </div>
      )}
      {movements.length > PREVIEW ? (
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="ghost" icon={all ? ChevronUpIcon : ChevronDownIcon} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Ver menos" : "Ver mais"}
          </Button>
        </div>
      ) : null}
    </Block>
  );
}

function MovementRow({ movement: m }: { movement: ReserveMovement }) {
  const { title, icon: Glyph, soft } = lookOf(m);
  const incoming = m.cents > 0;
  const other = m.other_account ? `${incoming ? "de" : "para"} ${m.other_account}` : null;
  return (
    <li className="flex items-start gap-3 py-2.5 lg:grid lg:grid-cols-[2.75rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.5fr)_8.5rem_10rem] lg:items-center lg:gap-x-4 lg:py-3">
      <span aria-hidden="true" className={cx("grid size-11 shrink-0 place-items-center rounded-2xl", soft ? "bg-accent-soft text-accent-text" : "bg-surface-muted text-ink-muted")}>
        <Glyph className="size-[22px]" />
      </span>
      <div className="min-w-0 flex-1 lg:contents">
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-6 font-semibold text-ink">{title}</p>
          <p className="num truncate text-[13.5px] leading-5 text-ink-muted">
            {m.date.slice(8, 10)}/{m.date.slice(5, 7)}
            {other ? <span className="lg:hidden">, {other}</span> : null}
          </p>
        </div>
        {other ? <p className="truncate text-[14px] text-ink-muted first-letter:uppercase max-lg:hidden lg:col-start-3 lg:row-start-1">{other}</p> : null}
        {m.notes ? <p className="mt-0.5 line-clamp-2 text-[13.5px] leading-5 break-words text-ink-muted lg:col-start-4 lg:row-start-1 lg:mt-0 lg:text-[14px]">{m.notes}</p> : null}
      </div>
      <div className="num shrink-0 text-right whitespace-nowrap lg:contents">
        <p className="text-[15px] leading-6 font-semibold text-ink lg:col-start-5 lg:row-start-1 lg:text-right">
          {incoming ? "+" : "-"} {formatBRL(Math.abs(m.cents))}
        </p>
        <p className="text-[13px] leading-5 text-ink-muted lg:col-start-6 lg:row-start-1 lg:text-right lg:text-[13.5px]">Saldo {formatBRL(m.balance_cents)}</p>
      </div>
    </li>
  );
}

function lookOf(m: ReserveMovement): { title: string; icon: IconType; soft?: boolean } {
  switch (m.reserve_kind) {
    case "deposit":
      return { title: "Guardado", icon: PiggyBankIcon, soft: true };
    case "withdrawal":
      return m.reason ? { title: `Resgate: ${REASONS[m.reason].label}`, icon: REASONS[m.reason].icon } : { title: "Resgate", icon: HandCoinsIcon };
    case "yield":
      return { title: "Rendimento", icon: TrendingUpIcon, soft: true };
    case null:
      // Made as a plain transfer, or imported.
      if (m.type === "transfer" && m.cents > 0) return { title: m.description === "Transferência" ? "Guardado" : m.description, icon: PiggyBankIcon, soft: true };
      if (m.type === "transfer") return { title: m.description === "Transferência" ? "Resgate" : m.description, icon: HandCoinsIcon };
      return { title: m.description, icon: m.cents > 0 ? ArrowDownLeftIcon : ArrowUpRightIcon };
  }
}

function byMonth(movements: ReserveMovement[]) {
  const groups: { month: YearMonth; items: ReserveMovement[] }[] = [];
  for (const m of movements) {
    const month = monthOf(m.date);
    const open = groups.at(-1);
    if (open?.month === month) open.items.push(m);
    else groups.push({ month, items: [m] });
  }
  return groups;
}
