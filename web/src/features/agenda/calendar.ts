import { addDays, daysInMonth, firstDay, monthOf, MONTH_NAMES, type IsoDate, type YearMonth } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { weekdayOf } from "@/domain/quick-add";
import type { AppointmentOccurrence, AppointmentRepeat } from "@/server/api/agenda";
import type { AgendaItem } from "@/server/api/invoices";

// Pure view model of the Agenda screen.

export type ItemGroup = "appointments" | "bills" | "income";
/** A filter chip: pending items by group, and the appointments already done. */
export type Filter = ItemGroup | "done";

type Common = { key: string; group: ItemGroup; date: IsoDate; title: string; done: boolean };
type MoneyItem = Common & { kind: "money"; cents: number; source: AgendaItem };
export type AppointmentItem = Common & { kind: "appointment"; source: AppointmentOccurrence };
export type CalendarItem = MoneyItem | AppointmentItem;

export const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const WEEKDAY_NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const REPEAT_LABELS: Record<AppointmentRepeat, string> = { none: "Não repete", weekly: "Toda semana", monthly: "Todo mês", yearly: "Todo ano" };

export const filterOf = (item: CalendarItem): Filter => (item.done ? "done" : item.group);

/** Weeks (Sunday to Saturday) that cover a month, with the days of its neighbours. */
export function monthWeeks(month: YearMonth): IsoDate[][] {
  const lead = weekdayOf(firstDay(month));
  const start = addDays(firstDay(month), -lead);
  return Array.from({ length: Math.ceil((lead + daysInMonth(month)) / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

/** First and last day of those weeks: what the page loads. */
export function visibleRange(month: YearMonth) {
  const weeks = monthWeeks(month);
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] };
}

/** Appointments first, then the bills and incomes still open: what is already paid leaves the calendar. */
export function buildItems(money: AgendaItem[], appointments: AppointmentOccurrence[]): CalendarItem[] {
  return [
    ...appointments.map((a): AppointmentItem => ({ kind: "appointment", key: `a${a.id}-${a.occurrence_date}`, group: "appointments", date: a.occurrence_date, title: a.title, done: a.done, source: a })),
    ...money.filter((i) => !i.paid).map(
      (i): MoneyItem => ({
        kind: "money",
        key: i.id,
        group: i.kind === "invoice" || i.amount_cents < 0 ? "bills" : "income",
        date: i.date,
        title: i.description,
        done: i.paid,
        cents: i.kind === "invoice" && !i.paid ? i.owed_cents : Math.abs(i.amount_cents),
        source: i,
      }),
    ),
  ];
}

/** Pending items come first in each day, so "+n mais" never hides one behind what is done. */
export function groupByDay(items: CalendarItem[]): Map<IsoDate, CalendarItem[]> {
  const map = new Map<IsoDate, CalendarItem[]>();
  for (const item of [...items].sort((a, b) => Number(a.done) - Number(b.done))) {
    const list = map.get(item.date);
    if (list) list.push(item);
    else map.set(item.date, [item]);
  }
  return map;
}

const pendingMoney = (items: CalendarItem[], group: ItemGroup) => {
  const pending = items.filter((i): i is MoneyItem => i.kind === "money" && !i.done && i.group === group);
  return { cents: pending.reduce((total, i) => total + i.cents, 0), count: pending.length };
};

/** Chip counts and the three cards, whatever the chips show. Everything but `today` is about the viewed month only. */
export function summarize(items: CalendarItem[], month: YearMonth, today: IsoDate) {
  const inMonth = items.filter((i) => monthOf(i.date) === month);
  const counts: Record<Filter, number> = { appointments: 0, bills: 0, income: 0, done: 0 };
  for (const item of inMonth) counts[filterOf(item)]++;
  const dueToday = items.filter((i) => i.date === today && !i.done);
  return {
    counts,
    toPay: pendingMoney(inMonth, "bills"),
    toReceive: pendingMoney(inMonth, "income"),
    today: { appointments: dueToday.filter((i): i is AppointmentItem => i.kind === "appointment"), bills: dueToday.filter((i) => i.group === "bills").length },
  };
}

/** "R$ 35,00" → "R$ 35"; "R$ 130,16" stays. */
export const shortValue = (cents: number) => formatBRL(cents).replace(/,00$/, "");

export const monthName = (month: YearMonth) => MONTH_NAMES[Number(month.slice(5, 7)) - 1].toLowerCase();
/** "15 de dezembro". */
export const dayLabel = (date: IsoDate) => `${Number(date.slice(8))} de ${monthName(monthOf(date))}`;
/** "Terça, 15 de dezembro". */
export const longDayLabel = (date: IsoDate) => `${WEEKDAY_NAMES[weekdayOf(date)]}, ${dayLabel(date)}`;

function relativeDay(date: IsoDate, today: IsoDate) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
  return days > 0 ? `em ${days} dias` : `há ${-days} dias`;
}

/** "Vence em 3 dias", "Venceu há 2 dias"... */
export function statusText(item: CalendarItem, today: IsoDate): string {
  const when = relativeDay(item.date, today);
  if (item.kind === "appointment") return item.done ? "Concluído" : when.charAt(0).toUpperCase() + when.slice(1);
  if (item.group === "income") return `Recebimento previsto ${when}`;
  return `${item.date < today ? "Venceu" : "Vence"} ${when}`;
}
