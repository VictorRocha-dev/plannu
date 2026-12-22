"use client";

import { ArrowLeftIcon, PlusIcon } from "@/components/icons";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { monthOf, type IsoDate, type YearMonth } from "@/domain/dates";
import { cx } from "@/lib/cx";
import { plural } from "@/lib/text";
import { dayLabel, filterOf, longDayLabel, monthWeeks, WEEKDAY_NAMES, WEEKDAY_SHORT, type CalendarItem } from "./calendar";
import { DOT, ItemDetails, ItemPillContent, ItemPopover, itemPillClasses, useAgendaActions } from "./ItemDetails";

/** A day shows up to this many items; above it, one fewer plus "+n mais". */
const MAX_PER_DAY = 3;

type Props = { month: YearMonth; byDay: Map<IsoDate, CalendarItem[]> };

function AddButton({ date, className }: { date: IsoDate; className?: string }) {
  const { createOn } = useAgendaActions();
  return (
    <button
      type="button"
      aria-label={`Novo compromisso em ${dayLabel(date)}`}
      onClick={() => createOn(date)}
      className={cx("grid place-items-center rounded-lg text-ink-muted transition hover:bg-accent-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus print:hidden", className)}
    >
      <PlusIcon aria-hidden="true" className="size-[18px]" />
    </button>
  );
}

function DayCell({ date, month, items, onOpenDay }: { date: IsoDate; month: YearMonth; items: CalendarItem[]; onOpenDay: () => void }) {
  const { today } = useAgendaActions();
  const outside = monthOf(date) !== month;
  const isToday = date === today;
  const shown = items.length > MAX_PER_DAY ? items.slice(0, MAX_PER_DAY - 1) : items;
  return (
    <td aria-current={isToday ? "date" : undefined} className={cx("group h-[116px] border-t border-l border-line px-1.5 py-2 align-top first:border-l-0", isToday ? "bg-accent-soft/70" : outside && "bg-surface-muted")}>
      <div className="flex h-7 items-center gap-2 pl-0.5">
        <time
          dateTime={date}
          aria-label={dayLabel(date)}
          className={cx("num grid h-7 min-w-7 place-items-center rounded-full text-[15px] font-medium", isToday ? "bg-accent font-semibold text-on-accent" : outside || date < today ? "text-ink-subtle" : "text-ink")}
        >
          {Number(date.slice(8))}
        </time>
        {isToday ? <span className="text-[13px] font-semibold text-accent-text">Hoje</span> : null}
        <AddButton date={date} className="ml-auto size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" />
      </div>
      {items.length ? (
        <ul className={cx("mt-1 space-y-1", outside && "opacity-75")}>
          {shown.map((item) => (
            <li key={item.key}>
              <ItemPopover item={item} className={itemPillClasses(item)}>
                <ItemPillContent item={item} />
              </ItemPopover>
            </li>
          ))}
          {items.length > shown.length ? (
            <li>
              <button type="button" onClick={onOpenDay} aria-label={`Ver mais ${items.length - shown.length} em ${dayLabel(date)}`} className="rounded-lg px-2 py-0.5 text-[13px] font-medium text-ink-muted hover:bg-accent-soft hover:text-ink">
                +{items.length - shown.length} mais
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </td>
  );
}

/** Everything in one day. Opening an item swaps the list for its details inside the same dialog. */
function DayDialog({ date, items, onClose }: { date: IsoDate; items: CalendarItem[]; onClose: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const { createOn } = useAgendaActions();
  const item = items.find((i) => i.key === key);
  const create = () => {
    onClose();
    createOn(date);
  };
  return (
    <Dialog open onClose={onClose} size="sm" title={longDayLabel(date)} footer={item ? undefined : <Button className="w-full" onClick={create}>Novo compromisso</Button>}>
      {item ? (
        <>
          <button type="button" onClick={() => setKey(null)} className="mb-3 flex items-center gap-1.5 rounded-md text-[14px] font-medium text-ink-muted hover:text-ink">
            <ArrowLeftIcon aria-hidden="true" className="size-[18px]" />
            Voltar para o dia
          </button>
          <ItemDetails item={item} title={<h3>{item.title}</h3>} onLeave={onClose} />
        </>
      ) : items.length ? (
        <ul className="space-y-1.5">
          {items.map((i) => (
            <li key={i.key}>
              <button type="button" onClick={() => setKey(i.key)} className={itemPillClasses(i, "row")}>
                <ItemPillContent item={i} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-center text-[14px] text-ink-muted">Nada neste dia.</p>
      )}
    </Dialog>
  );
}

/** Month grid, Sunday to Saturday, with the neighbour days dimmed. */
export function MonthGrid({ month, byDay, className }: Props & { className?: string }) {
  const [day, setDay] = useState<IsoDate | null>(null);
  return (
    <div className={cx("overflow-hidden rounded-2xl border border-line", className)}>
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((label, i) => (
              <th key={label} scope="col" abbr={WEEKDAY_NAMES[i]} className="h-10 bg-surface-muted px-3.5 text-left text-[14px] font-medium text-ink-muted">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => (
                <DayCell key={date} date={date} month={month} items={byDay.get(date) ?? []} onOpenDay={() => setDay(date)} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {day ? <DayDialog date={day} items={byDay.get(day) ?? []} onClose={() => setDay(null)} /> : null}
    </div>
  );
}

/** Phones: the whole month in small cells, a dot per item. A day opens its list; the items themselves are written below (DayList). */
export function CompactMonth({ month, byDay }: Props) {
  const { today } = useAgendaActions();
  const [day, setDay] = useState<IsoDate | null>(null);
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((label, i) => (
              <th key={label} scope="col" abbr={WEEKDAY_NAMES[i]} className="h-9 bg-surface-muted text-center text-[13px] font-medium text-ink-muted">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const items = byDay.get(date) ?? [];
                const isToday = date === today;
                const outside = monthOf(date) !== month;
                return (
                  <td key={date} aria-current={isToday ? "date" : undefined} className={cx("border-t border-l border-line p-0 first:border-l-0", isToday ? "bg-accent-soft/70" : outside && "bg-surface-muted")}>
                    <button
                      type="button"
                      onClick={() => setDay(date)}
                      aria-label={`${dayLabel(date)}${isToday ? ", hoje" : ""}, ${items.length ? plural(items.length, "item", "itens") : "nada"}`}
                      className="flex h-14 w-full flex-col items-center gap-1 pt-1.5 focus-visible:outline-offset-[-2px]"
                    >
                      <span className={cx("num grid size-7 place-items-center rounded-full text-[15px] font-medium", isToday ? "bg-accent font-semibold text-on-accent" : outside || date < today ? "text-ink-subtle" : "text-ink")}>{Number(date.slice(8))}</span>
                      <span className="flex gap-1">
                        {items.slice(0, MAX_PER_DAY).map((item) => (
                          <span key={item.key} className={cx("size-1.5 rounded-full", DOT[filterOf(item)])} />
                        ))}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {day ? <DayDialog date={day} items={byDay.get(day) ?? []} onClose={() => setDay(null)} /> : null}
    </div>
  );
}

/** Phones: only the days with something, plus today. */
export function DayList({ month, byDay, className }: Props & { className?: string }) {
  const { today } = useAgendaActions();
  const days = monthWeeks(month)
    .flat()
    .filter((date) => monthOf(date) === month && (date === today || byDay.has(date)));
  return (
    <div className={className}>
      {days.length === 0 ? <p className="py-10 text-center text-[14px] text-ink-muted">Nada neste mês.</p> : null}
      <ul className="divide-y divide-line">
        {days.map((date) => (
          <li key={date} className="py-3">
            <div className="flex min-h-8 items-center gap-2">
              <h2 className={cx("text-[15px] font-semibold", date < today ? "text-ink-subtle" : "text-ink")}>{longDayLabel(date)}</h2>
              {date === today ? <span className="rounded-lg bg-accent px-2 py-0.5 text-[13px] font-semibold text-on-accent">Hoje</span> : null}
              <AddButton date={date} className="ml-auto size-10" />
            </div>
            {byDay.has(date) ? (
              <ul className="mt-1.5 space-y-1.5">
                {byDay.get(date)!.map((item) => (
                  <li key={item.key}>
                    <ItemPopover item={item} className={itemPillClasses(item, "row")}>
                      <ItemPillContent item={item} />
                    </ItemPopover>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-ink-muted">Nada para hoje.</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
