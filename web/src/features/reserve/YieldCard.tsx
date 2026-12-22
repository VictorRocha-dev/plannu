import { useState } from "react";
import { Block } from "@/components/common/Card";
import Link from "next/link";
import { ChartNoAxesIcon, ChevronRightIcon, LeafIcon, PlusIcon, type IconType } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { addMonths, monthOf, type IsoDate } from "@/domain/dates";
import { annualYield, yieldAlone } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import { useStoredState } from "@/hooks/useStoredState";
import { plural } from "@/lib/format";
import type { Reserve, ReserveMonth } from "@/server/api/reserve";
import { PendingYield } from "./PendingYield";
import { PlanRow, yieldOf } from "./PlanSummary";
import { shortMoney } from "./status";
import { BarChart, Message, pastBars, pastText, type Bar } from "./TrackingCard";

type Props = {
  reserve: Reserve;
  history: ReserveMonth[];
  /** Linked accounts that can take the yield. */
  accounts: Account[];
  today: IsoDate;
  onRaise: () => void;
  onYield: () => void;
};

type View = "past" | "year" | "years";
const SETTLED_KEY = "yf-reserve-next-step";
const YEAR = 12;
const YEARS = 5;

/** A complete reserve has no plan left: what matters now is how much it earns by itself. */
export function YieldCard({ reserve, history, accounts, today, onRaise, onYield }: Props) {
  const { plan, current_cents: current } = reserve;
  const [view, setView] = useState<View>("year");
  const annual = annualYield(plan);
  const earned = yieldAlone(current, annual, YEARS * YEAR);
  const months = view === "years" ? Array.from({ length: YEARS }, (_, i) => (i + 1) * YEAR) : Array.from({ length: YEAR }, (_, i) => i + 1);
  const future = months.map((n): Bar => ({ month: addMonths(monthOf(today), n), tick: view === "years" ? plural(n / YEAR, "ano", "anos") : plural(n, "mês", "meses"), saved: earned[n], earned: 0 }));
  const bars = view === "past" ? pastBars(history) : future;
  const yields = earned[YEAR] > 0;
  // "Só deixar rendendo" answers the question for this target; a larger one asks again.
  const [settled, setSettled] = useStoredState<number | null>(SETTLED_KEY, null);

  return (
    <Block title={yields ? "Seu dinheiro não para de crescer" : "Sua reserva está completa"}>
      {/* The inner lines reach the edges of the card. */}
      <div className="-mx-5 grid border-t border-line sm:-mx-7 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2.6fr)]">
        <div className="flex flex-col px-5 py-2 max-lg:border-b max-lg:border-line sm:px-7 lg:border-r lg:border-line">
          <dl className="flex flex-1 flex-col divide-y divide-line *:flex-1">
            {yields ? (
              <>
                <Earned label="Rende por dia, em média" value={shortMoney(Math.round(earned[1] / 30))} />
                <Earned label="Rende por mês" value={about(earned[1])} />
              </>
            ) : null}
            <PlanRow label="Rendimento" {...yieldOf(plan)} action="Alterar o rendimento" onEdit={onYield} />
          </dl>
          <PendingYield reserve={reserve} accounts={accounts} className="my-3" />
        </div>
        <div className="flex min-w-0 flex-col px-5 py-5 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="num text-[15px] leading-6 font-medium text-ink">
              {view === "past" ? pastText(history, current) : yields ? `Sem guardar mais nada, você ganha cerca de ${about(future[future.length - 1].saved)} em ${view === "years" ? `${YEARS} anos` : "1 ano"}.` : "Seu dinheiro também pode render."}
            </p>
            <SegmentedControl
              label="Período"
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "past", label: "Até aqui" },
                { value: "year", label: "Em 1 ano" },
                { value: "years", label: `Em ${YEARS} anos` },
              ]}
            />
          </div>
          {view !== "past" && !yields ? (
            <Message scene="grow" text="Conte onde esse dinheiro rende e veja quanto ele cresce sozinho." action="Escolher o rendimento" onAction={onYield} />
          ) : (
            <>
              <BarChart key={view} bars={bars} ahead={view !== "past"} name={view === "past" ? undefined : "Rendimento"} />
              {view === "past" ? null : (
                <p className="mt-3 text-[13px] leading-5 text-ink-muted">
                  {plan.yield_kind === "savings" ? "Estimativa com a taxa de hoje, sem a TR." : "Estimativa com a taxa de hoje, antes do imposto de renda."}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {settled === plan.target_cents ? (
        <div className="-mx-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-5 pt-5 sm:-mx-7 sm:px-7 sm:-mb-2">
          <div className="min-w-0">
            <h3 className="text-[15.5px] leading-6 font-semibold text-ink">Quer ainda mais segurança?</h3>
            <p className="text-[14px] leading-5 text-ink-muted">Escolha uma meta maior. O que você já guardou continua rendendo.</p>
          </div>
          <Button variant="soft" icon={PlusIcon} className="max-sm:w-full" onClick={onRaise}>
            Aumentar reserva
          </Button>
        </div>
      ) : (
        <NextSteps onRaise={onRaise} onStay={() => setSettled(plan.target_cents)} />
      )}
    </Block>
  );
}

/** Larger estimates go without cents. */
const about = (cents: number) => shortMoney(Math.round(cents / 100) * 100);

function Earned({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col justify-center py-3">
      <dt className="text-[13.5px] leading-5 text-ink-muted">{label}</dt>
      <dd className="num text-[22px] leading-8 font-semibold tracking-tight text-ink">+ {value}</dd>
    </div>
  );
}

const choice = "group flex h-full w-full items-center gap-3.5 px-5 py-4 text-left transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2 sm:px-7 lg:px-6";

/** The reserve is done: three ways to go on, none of them better than the others. */
function NextSteps({ onRaise, onStay }: { onRaise: () => void; onStay: () => void }) {
  return (
    <section aria-labelledby="reserve-next" className="-mx-5 -mb-5 border-t border-line pt-5 sm:-mx-7 sm:-mb-7">
      <h3 id="reserve-next" className="px-5 text-[15.5px] leading-6 font-semibold text-ink sm:px-7">
        O que você quer fazer agora?
      </h3>
      <ul className="mt-3 grid overflow-hidden rounded-b-3xl border-t border-line max-lg:divide-y max-lg:divide-line lg:grid-cols-3 lg:divide-x lg:divide-line">
        <li>
          <button type="button" className={choice} onClick={onRaise}>
            <Choice icon={PlusIcon} title="Aumentar a reserva" text="Uma meta maior, para mais meses de tranquilidade." />
          </button>
        </li>
        <li>
          <Link href="/investimentos" className={choice}>
            <Choice icon={ChartNoAxesIcon} title="Começar a investir" text="Acompanhe outros investimentos em um lugar só." />
          </Link>
        </li>
        <li>
          <button type="button" className={choice} onClick={onStay}>
            <Choice icon={LeafIcon} title="Só deixar rendendo" text="Está ótimo assim. Você pode mudar de ideia quando quiser." />
          </button>
        </li>
      </ul>
    </section>
  );
}

function Choice({ icon: Icon, title, text }: { icon: IconType; title: string; text: string }) {
  return (
    <>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-6 font-semibold text-ink">{title}</span>
        <span className="block text-[13.5px] leading-5 text-ink-muted">{text}</span>
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
    </>
  );
}
