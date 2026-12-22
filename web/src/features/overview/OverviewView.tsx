"use client";

import {
  ArrowLeftRightIcon,
  CalendarIcon,
  CardReceiveIcon,
  CardSendIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CirclePlusIcon,
  DislikeIcon,
  DollarIcon,
  EyeIcon,
  EyeOffIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
  PlusIcon,
  SettingsIcon,
  type IconType,
} from "@/components/icons";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type ReactNode } from "react";
import { Highlight } from "@/components/common/Card";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { useComposer } from "@/components/finance/Composer";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { useLookup } from "@/components/finance/RefsContext";
import { pageClasses } from "@/components/layout/Page";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InfoTip } from "@/components/ui/InfoTip";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/ui/Toaster";
import { Tooltip } from "@/components/ui/Tooltip";
import { brDate, greeting, MONTH_NAMES, parseYm, periodLabel, type YearMonth } from "@/domain/dates";
import type { Account, CardSummary, Transaction } from "@/domain/types";
import { useStoredState } from "@/hooks/useStoredState";
import { cx } from "@/lib/cx";
import { readTheme, serverTheme, setTheme, subscribeTheme } from "@/lib/theme";
import { setPaidAction } from "@/server/api/transactions-actions";
import type { BudgetView } from "@/server/api/budget";
import type { Bill } from "@/server/api/invoices";
import type { CategoryTotal } from "@/server/api/overview";
import type { Portfolio } from "@/server/api/investments";
import type { Reserve } from "@/server/api/reserve";
import { AccountDialog } from "../accounts/AccountDialog";
import { PayInvoiceDialog } from "../cards/PayInvoiceDialog";
import { TransactionDrawer } from "../transactions/TransactionDrawer";
import { BudgetWidget } from "./BudgetWidget";
import { InvestmentsWidget } from "./InvestmentsWidget";
import { BILL_HEIGHT, BILLS_LIMIT, BILLS_PREVIEW, billsHeight, billsPreview, INVESTMENTS_HEIGHT, listHeights, planHeight, splitColumns, WIDGET_KEYS, type WidgetKey } from "./layout";
import { ReserveWidget } from "./ReserveWidget";
import { PlanInvite } from "./PlanInvite";
import { TOP_COUNT, type TopRow } from "./top-expenses";
import { TopExpensesWidget } from "./TopExpensesWidget";
import { BigValue, money } from "./values";
import { WidgetFrame, type Fold } from "./WidgetFrame";

type Props = {
  firstName: string;
  /** The first-use guide was left for later: a quiet line leads back to it. */
  resumeGuide?: boolean;
  month: YearMonth;
  today: string;
  totals: { income: number; expense: number };
  accounts: Account[];
  cards: CardSummary[];
  toPay: Bill[];
  toReceive: Bill[];
  top: CategoryTotal[];
  reserve: Reserve | null;
  budget: BudgetView | null;
  /** Null when nothing was ever invested. */
  portfolio: Portfolio | null;
};

const LABELS: Record<WidgetKey, string> = {
  budget: "Orçamento",
  reserve: "Reserva de emergência",
  investments: "Investimentos",
  toPay: "Despesas a pagar",
  toReceive: "Receitas a receber",
  accounts: "Minhas contas",
  cards: "Meus cartões",
  top: "Maiores gastos",
};
const NONE: Partial<Record<WidgetKey, boolean>> = {};

export function OverviewView(props: Props) {
  const { firstName, month, totals } = props;
  const { create } = useComposer();
  const [hidden, setHidden] = useStoredState("yf-hide-values", false);
  const [compact, setCompact] = useStoredState("yf-compact", false);
  const [visible, setVisible] = useStoredState("yf-widgets", NONE);
  const [folded, setFolded] = useState(NONE);
  const [expanded, setExpanded] = useState(NONE);
  const [customize, setCustomize] = useState(false);
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  // Investments show up only once something is invested, with no invitation before that.
  const invested = props.portfolio?.holdings.some((h) => !h.closed) ?? false;
  const available = WIDGET_KEYS.filter((k) => k !== "investments" || invested);
  const show = (k: WidgetKey) => visible[k] !== false;
  const shown = available.filter(show);

  const top = useTopRows(props.top);
  const heights = {
    toPay: billsHeight(openBills(props.toPay).length, expanded.toPay === true),
    toReceive: billsHeight(openBills(props.toReceive).length, expanded.toReceive === true),
    ...listHeights({ accounts: props.accounts.filter((a) => a.include_in_total).length, cards: props.cards.length, categories: Math.min(top.length, TOP_COUNT) }),
    budget: planHeight(props.budget !== null),
    reserve: planHeight(props.reserve !== null),
    investments: INVESTMENTS_HEIGHT,
  };
  const isInvite = (k: WidgetKey) => (k === "budget" && !props.budget) || (k === "reserve" && !props.reserve);
  const columns = splitColumns(shown.map((key) => ({ key, height: heights[key], open: !folded[key] })));

  // A folded card can change columns: the focus goes with it.
  const area = useRef<HTMLDivElement>(null);
  const toggled = useRef<WidgetKey | null>(null);
  useEffect(() => {
    if (toggled.current) area.current?.querySelector<HTMLElement>(`[data-widget="${toggled.current}"] [aria-expanded]`)?.focus({ preventScroll: true });
    toggled.current = null;
  }, [folded]);

  const render = (k: WidgetKey, grow = false, spare = 0) => {
    const view = { hidden, compact };
    const fold: Fold = {
      open: !folded[k],
      onToggle: () => {
        toggled.current = k;
        setFolded({ ...folded, [k]: !folded[k] });
      },
      grow,
    };
    const list = { all: expanded[k] === true, onAll: (on: boolean) => setExpanded({ ...expanded, [k]: on }), preview: billsPreview(spare), today: props.today };
    switch (k) {
      case "budget":
        return props.budget ? <BudgetWidget budget={props.budget} today={props.today} {...view} /> : <PlanInvite plan="budget" compact={compact} />;
      case "reserve":
        return props.reserve ? <ReserveWidget reserve={props.reserve} accounts={props.accounts} today={props.today} {...view} /> : <PlanInvite plan="reserve" compact={compact} />;
      case "investments":
        return props.portfolio ? <InvestmentsWidget portfolio={props.portfolio} {...view} /> : null;
      case "toPay":
        return <BillsWidget bills={props.toPay} fold={fold} {...list} {...view} />;
      case "toReceive":
        return <BillsWidget bills={props.toReceive} fold={fold} {...list} {...view} income />;
      case "accounts":
        return <AccountsWidget accounts={props.accounts} fold={fold} {...view} />;
      case "cards":
        return <CardsWidget cards={props.cards} month={month} fold={fold} {...view} />;
      case "top":
        return <TopExpensesWidget title={LABELS.top} rows={top} month={month} today={props.today} fold={fold} {...view} />;
    }
  };

  const gap = compact ? "gap-3" : "gap-5";
  return (
    <div className={cx(pageClasses, "flex flex-col", gap)}>
      <section className={cx("flex items-center justify-between gap-x-4 gap-y-3 rounded-3xl sm:flex-wrap border border-line bg-surface", compact ? "px-4 py-2" : "px-5 py-3.5 sm:px-7")}>
        <h1 className="flex min-w-0 gap-x-3.5 gap-y-0.5 text-[15px] max-sm:flex-col sm:flex-wrap sm:items-center font-normal text-ink-muted">
          <span>
            {greeting()}
            {firstName ? (
              <>
                , <strong className="font-semibold text-ink">{firstName}</strong>
              </>
            ) : null}
          </span>
          <span aria-hidden="true" className="hidden h-5 w-px bg-line-strong sm:block" />
          <span>
            <span className="max-sm:hidden">Período atual </span>
            <strong className="font-semibold text-ink">{periodLabel(month)}</strong>
          </span>
        </h1>
        <div className="flex shrink-0 items-center gap-2.5">
          <Switch className="mr-3 max-sm:hidden" size="sm" labelSide="end" checked={theme === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} label="Modo escuro" />
          <SquareButton label="Personalizar a visão geral" icon={MonitorIcon} onClick={() => setCustomize(true)} />
          <SquareButton label={compact ? "Expandir conteúdo" : "Compactar conteúdo"} icon={compact ? MaximizeIcon : MinimizeIcon} pressed={compact} onClick={() => setCompact(!compact)} />
        </div>
      </section>

      {props.resumeGuide ? (
        <p className="px-1 text-[14px] text-ink-muted">
          <Link href="/onboarding" className="inline-flex items-center gap-1.5 font-medium text-accent-text underline-offset-2 hover:underline">
            Continuar a configuração
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </p>
      ) : null}

      <section aria-label="Resumo do mês" className={cx("flex flex-wrap items-center justify-between gap-x-6 gap-y-5 rounded-3xl border border-line bg-surface", compact ? "px-4 py-4" : "px-5 py-6 sm:px-7 sm:py-8")}>
        <div className="flex items-center gap-3.5 max-[350px]:gap-2 sm:gap-5">
          <SquareButton label={hidden ? "Mostrar valores" : "Esconder valores"} icon={hidden ? EyeOffIcon : EyeIcon} pressed={hidden} onClick={() => setHidden(!hidden)} />
          <MonthTotal label="Receita mensal" cents={totals.income} hidden={hidden} icon={CardReceiveIcon} iconClass="text-info" />
          <span aria-hidden="true" className="h-10 w-px bg-line-strong" />
          <MonthTotal label="Despesa mensal" cents={-totals.expense} hidden={hidden} icon={CardSendIcon} iconClass="text-accent" />
        </div>
        <div className="flex items-center gap-2.5 max-sm:grid max-sm:w-full max-sm:grid-cols-3 max-sm:gap-2">
          <Button icon={DollarIcon} className={cx(quickClasses, "[&_svg]:text-accent")} onClick={() => create("expense")}>
            Despesa
          </Button>
          <Button icon={DollarIcon} className={cx(quickClasses, "[&_svg]:text-info")} onClick={() => create("income")}>
            Receita
          </Button>
          <Button icon={ArrowLeftRightIcon} className={quickClasses} onClick={() => create("transfer")}>
            <span className="sm:hidden">Transferir</span>
            <span className="max-sm:hidden">Transferência</span>
          </Button>
          <span aria-hidden="true" className="mx-1 h-7 w-px bg-line-strong max-sm:hidden" />
          <Tooltip content="Novo lançamento (D, R ou T)">
            <Button variant="primary" icon={PlusIcon} aria-label="Novo lançamento" className="max-sm:hidden" onClick={() => create("expense")} />
          </Tooltip>
        </div>
      </section>

      <div ref={area} className={cx("grid", columns.length > 1 && "lg:grid-cols-2", gap)}>
        {columns.map(({ keys, spare }, i) => {
          const last = keys.findLast((k) => !folded[k]);
          return (
            <div key={i} className={cx("max-lg:contents lg:flex lg:min-w-0 lg:flex-col", gap)}>
              {keys.map((k) => (
                // Phones have one column: there the cards follow the order of the page.
                <div key={k} data-widget={k} className={cx("flex min-w-0 flex-col *:grow max-lg:order-(--order)", isInvite(k) ? "lg:max-h-36 lg:grow" : k === last && "lg:grow")} style={{ "--order": WIDGET_KEYS.indexOf(k) } as CSSProperties}>
                  {render(k, k === last, spare)}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <Dialog open={customize} onClose={() => setCustomize(false)} title="Personalizar a visão geral" description="Escolha os blocos que aparecem na visão geral." size="sm">
        <div className="flex flex-col gap-4">
          {available.map((k) => (
            <Switch key={k} checked={show(k)} onChange={(on) => setVisible({ ...visible, [k]: on })} label={LABELS[k]} />
          ))}
        </div>
      </Dialog>
    </div>
  );
}

/** "- R$ 35,00" / "+ R$ 4.000,00", as in the pending lists. */
const signedMoney = (cents: number, hidden: boolean) => `${cents < 0 ? "-" : "+"} ${money(Math.abs(cents), hidden)}`;

const quickClasses = "max-[350px]:[&_svg]:hidden max-sm:px-2 max-sm:text-[13.5px]";
const squareClasses = "grid size-11 shrink-0 place-items-center rounded-xl border border-line text-ink-muted transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink";

function SquareButton({ label, icon: Glyph, pressed, onClick }: { label: string; icon: IconType; pressed?: boolean; onClick: () => void }) {
  return (
    <Tooltip content={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick} className={squareClasses}>
        <Glyph aria-hidden="true" className="size-[22px]" />
      </button>
    </Tooltip>
  );
}

function MonthTotal({ label, cents, hidden, icon: Glyph, iconClass }: { label: string; cents: number; hidden: boolean; icon: IconType; iconClass: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[14px] whitespace-nowrap text-ink-muted max-sm:text-[13px]">
        {label} <Glyph aria-hidden="true" className={cx("size-5 max-sm:hidden", iconClass)} />
      </p>
      <p className="num mt-0.5 text-[22px] leading-8 font-semibold tracking-tight whitespace-nowrap text-ink max-sm:text-[17px] max-sm:leading-6">{money(cents, hidden)}</p>
    </div>
  );
}

function WidgetFooter({ manageLabel, manageHref, children }: { manageLabel: string; manageHref: string; children: ReactNode }) {
  return (
    <div className="mt-auto flex items-center justify-between pt-4">
      <Tooltip content={manageLabel}>
        <Link href={manageHref} aria-label={manageLabel} className={squareClasses}>
          <SettingsIcon aria-hidden="true" className="size-[22px]" />
        </Link>
      </Tooltip>
      {children}
    </div>
  );
}

type WidgetProps = { hidden: boolean; compact: boolean; fold: Fold };

/** Only the accounts that count in the total: the ones marked "Não somar no Saldo Geral" stay on /contas. */
function AccountsWidget({ accounts, hidden, compact, fold }: Pick<Props, "accounts"> & WidgetProps) {
  const [adding, setAdding] = useState(false);
  const counted = accounts.filter((a) => a.include_in_total);
  const total = counted.reduce((s, a) => s + a.balance_cents, 0);
  return (
    <WidgetFrame title={LABELS.accounts} fold={fold} compact={compact}>
      <Highlight label="Saldo geral">
        <BigValue cents={total} hidden={hidden} />
      </Highlight>
      <div className={cx("border-t border-line", compact ? "mt-3 pt-2" : "mt-4 pt-5")}>
        {counted.length ? (
          <ul>
            {counted.map((a) => (
              <li key={a.id}>
                <Link href={`/contas/${a.id}`} className={cx("-mx-2 flex items-center gap-3 rounded-xl px-2 hover:bg-surface-muted", compact ? "py-1.5" : "py-2.5")}>
                  <InstitutionMark institution={a.institution} color={a.color} name={a.name} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-medium text-ink">{a.name}</span>
                    <span className="block text-[13.5px] text-ink-muted">Conta manual</span>
                  </span>
                  <span className={cx("num text-[14.5px] font-medium whitespace-nowrap", a.balance_cents < 0 ? "text-danger" : "text-info")}>{money(a.balance_cents, hidden)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-[14.5px] text-ink-muted">Nenhuma conta somada no Saldo Geral.</p>
        )}
      </div>
      <WidgetFooter manageLabel="Gerenciar contas" manageHref="/contas">
        <Button variant="soft" icon={CirclePlusIcon} onClick={() => setAdding(true)}>
          Adicionar conta
        </Button>
      </WidgetFooter>
      <AccountDialog open={adding} onClose={() => setAdding(false)} />
    </WidgetFrame>
  );
}

function CardsWidget({ cards, month, hidden, compact, fold }: Pick<Props, "cards" | "month"> & WidgetProps) {
  const next = cards[0]?.current_invoice ?? month;
  // Purchases are negative amounts; a bill reads better as the positive value to pay.
  const billOf = (c: CardSummary) => 0 - (c.current_total_cents + c.current_paid_cents);
  const total = cards.reduce((s, c) => s + billOf(c), 0);
  return (
    <WidgetFrame title={LABELS.cards} fold={fold} compact={compact}>
      <Highlight
        label={
          <>
            Faturas de {MONTH_NAMES[parseYm(next).month - 1]} <InfoTip text="Soma das faturas atuais dos seus cartões." className="-my-1" />
          </>
        }
      >
        <BigValue cents={total} hidden={hidden} />
      </Highlight>
      <ul className={cx("flex flex-col border-t border-line", compact ? "mt-3 gap-3 pt-3" : "mt-4 gap-5 pt-7")}>
        {cards.map((c) => (
          <li key={c.id}>
            <div className="flex items-center gap-3">
              <InstitutionMark shape="square" institution={c.institution} color={c.color} name={c.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium text-ink">{c.name.trim()}</span>
                <span className="block text-[13.5px] text-ink-muted">Cartão manual</span>
              </span>
              <Link href={`/cartoes/${c.id}?fatura=${c.current_invoice}`} aria-label={`Ver fatura de ${c.name.trim()}`} className="inline-flex h-10 items-center rounded-xl border border-line px-4 text-[14px] font-semibold text-ink hover:border-line-strong hover:bg-surface-muted">
                Ver fatura
              </Link>
            </div>
            <div className={cx("mt-2.5 flex items-center justify-between rounded-2xl bg-surface-muted px-4", compact ? "py-2" : "py-3")}>
              <span>
                <span className="block text-[13px] text-ink-muted">Disponível</span>
                <span className="num block text-[14.5px] font-semibold text-ink">{money(c.available_cents, hidden)}</span>
              </span>
              <span className="text-right">
                <span className="block text-[13px] text-ink-muted">
                  Fatura atual (Venc. {c.due_day}/{parseYm(c.current_invoice).month})
                </span>
                <span className={cx("num block text-[14.5px] font-semibold", billOf(c) > 0 ? "text-danger" : "text-ink")}>{money(billOf(c), hidden)}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <WidgetFooter manageLabel="Gerenciar cartões" manageHref="/cartoes">
        <Link href="/cartoes?novo=1" className={buttonClasses("soft")}>
          <CirclePlusIcon aria-hidden="true" className="size-5" />
          Adicionar cartão
        </Link>
      </WidgetFooter>
    </WidgetFrame>
  );
}

/** "i{card id}-2026-12" → "2026-12": the bill's month, from the id `pendingItems` gives it (the card id has dashes too, the month is the last 7 characters). */
const invoiceMonthOf = (b: Bill) => b.id.slice(-7);

/** A pending item: the whole line (but the pay button) opens its details. */
const rowClasses = "-ml-2 flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 pr-2 pl-2 text-left transition-colors hover:bg-surface-muted";

/** What the card lists when it opens: overdue first, when there are any. */
const openBills = (bills: Bill[]) => (bills.some((b) => b.overdue) ? bills.filter((b) => b.overdue) : bills);

type BillsProps = WidgetProps & { bills: Bill[]; today: string; /** "Ver mais" pressed. */ all: boolean; onAll: (all: boolean) => void; preview: number; income?: boolean };

function BillsWidget({ bills, today, all, onAll, preview, income = false, hidden, compact, fold }: BillsProps) {
  const title = income ? LABELS.toReceive : LABELS.toPay;
  const refs = useLookup();
  const [paying, setPaying] = useState<Bill | null>(null);
  // The lançamento in the details drawer, the same one Lançamentos opens.
  const [open, setOpen] = useState<Transaction | null>(null);
  // Paying from the drawer takes the line off the list: the focus then goes to the card's first line (or its fold button), not to the page.
  const card = useRef<HTMLElement | null>(null);
  const holdCard = (el: HTMLElement | null) => {
    if (el) card.current = el.closest("section");
  };
  const closeDrawer = () => {
    setOpen(null);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        (card.current?.querySelector<HTMLElement>("ul > li > :first-child") ?? card.current?.querySelector<HTMLElement>("[aria-expanded]"))?.focus();
      }),
    );
  };
  const [pending, start] = useTransition();
  const overdue = bills.filter((b) => b.overdue);
  const upcoming = bills.filter((b) => !b.overdue);
  const [picked, setPicked] = useState<"overdue" | "upcoming">(overdue.length ? "overdue" : "upcoming");
  // Falls back when the last overdue item gets paid.
  const tab = overdue.length ? picked : "upcoming";
  const list = tab === "overdue" ? overdue : upcoming;
  const shown = all ? list : list.slice(0, preview);

  const markPaid = (b: Bill) => {
    if (b.kind === "invoice") return setPaying(b);
    start(async () => {
      const r = await setPaidAction(b.transaction_id!, true);
      if (r.ok) notify.success(income ? "Marcado como recebido." : "Marcado como pago.");
      else notify.error(r.error);
    });
  };

  const upcomingLabel = (
    <>
      <CalendarIcon aria-hidden="true" className="size-5" />
      Próximos vencimentos ({upcoming.length})
    </>
  );
  const tabClasses = (on: boolean) => cx("flex min-h-9 items-center justify-center gap-2 rounded-xl px-2", on ? "bg-indicator text-ink shadow-soft" : "text-ink-muted hover:text-ink");

  return (
    <WidgetFrame title={title} fold={fold} compact={compact}>
      {overdue.length ? (
        <div ref={holdCard} role="group" aria-label={title} className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-muted p-1 text-[14px] font-medium">
          <button type="button" aria-pressed={tab === "overdue"} onClick={() => setPicked("overdue")} className={cx(tabClasses(tab === "overdue"), tab === "overdue" && "text-danger")}>
            Atrasadas ({overdue.length})
          </button>
          <button type="button" aria-pressed={tab === "upcoming"} onClick={() => setPicked("upcoming")} className={tabClasses(tab === "upcoming")}>
            {upcomingLabel}
          </button>
        </div>
      ) : (
        <p ref={holdCard} className="flex h-[42px] items-center justify-center gap-2 rounded-2xl bg-surface-muted text-[14.5px] font-medium text-ink-muted">{upcomingLabel}</p>
      )}
      {shown.length === 0 ? (
        <p className="py-8 text-center text-[14.5px] text-ink-muted">{income ? "Nenhuma receita pendente." : "Nenhuma despesa pendente."}</p>
      ) : (
        <ul className={cx("mt-2.5", all && list.length > BILLS_LIMIT && "lg:-mr-3 lg:max-h-(--limit) lg:overflow-y-auto lg:pr-3")} style={{ "--limit": `${BILLS_LIMIT * BILL_HEIGHT}px` } as CSSProperties}>
          {shown.map((b, i) => {
            const cat = refs.category(b.category_id);
            const card = refs.card(b.card_id);
            const payLabel = b.kind === "invoice" ? "Pagar fatura" : income ? "Marcar como recebida" : "Marcar como paga";
            const item = (
              <>
                {card ? <InstitutionMark shape="square" institution={card.institution} color={card.color} name={card.name} size={40} /> : <CategoryMark color={cat?.color} icon={cat?.icon} size={40} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium text-ink">{b.description}</span>
                  <span className={cx("block text-[13px]", b.date < today ? "text-danger" : "text-ink-muted")}>
                    {b.date < today ? "Venceu" : "Vence"} <strong className="num font-semibold">{brDate(b.date)}</strong>
                  </span>
                </span>
                <span className="num text-[14.5px] whitespace-nowrap text-ink-muted">{signedMoney(b.amount_cents, hidden)}</span>
              </>
            );
            return (
              <li key={b.id} className={cx("flex items-center gap-0.5", !compact && "py-1", !all && i >= BILLS_PREVIEW && "max-lg:hidden")}>
                {b.transaction ? (
                  <button type="button" aria-haspopup="dialog" onClick={() => setOpen(b.transaction)} className={rowClasses}>
                    {item}
                  </button>
                ) : card ? (
                  // A card bill has no lançamento of its own: it opens on the bill page.
                  <Link href={`/cartoes/${card.id}?fatura=${invoiceMonthOf(b)}`} className={rowClasses}>
                    {item}
                  </Link>
                ) : (
                  <div className={cx(rowClasses, "hover:bg-transparent")}>{item}</div>
                )}
                <Tooltip content={payLabel}>
                  <button type="button" disabled={pending} onClick={() => markPaid(b)} aria-label={`${payLabel}: ${b.description}`} className="-mr-1.5 grid size-10 shrink-0 place-items-center rounded-full text-ink-subtle hover:bg-success-soft hover:text-success">
                    <DislikeIcon aria-hidden="true" className="size-5" />
                  </button>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > BILLS_PREVIEW ? (
        <div className={cx("mt-2 flex justify-center", list.length <= preview && "lg:hidden")}>
          <Button size="sm" icon={all ? ChevronUpIcon : ChevronDownIcon} aria-expanded={all} onClick={() => onAll(!all)}>
            {all ? "Ver menos" : "Ver mais"}
          </Button>
        </div>
      ) : null}
      {paying && paying.card_id ? <PayInvoiceDialog open onClose={() => setPaying(null)} cardId={paying.card_id} month={invoiceMonthOf(paying)} owedCents={-paying.amount_cents} /> : null}
      <TransactionDrawer transaction={open} onClose={closeDrawer} today={today} />
    </WidgetFrame>
  );
}

/** Subcategories roll up into their parent in the chart. */
function useTopRows(top: CategoryTotal[]): TopRow[] {
  const refs = useLookup();
  const byParent = new Map<string | null, number>();
  for (const t of top) {
    const key = refs.category(t.category_id)?.parent_id ?? t.category_id;
    byParent.set(key, (byParent.get(key) ?? 0) + t.total_cents);
  }
  return [...byParent.entries()].map(([id, total]) => ({ id, total: -total })).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
}
