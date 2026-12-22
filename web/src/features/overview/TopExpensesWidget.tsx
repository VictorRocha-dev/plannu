"use client";

import { ChevronRightIcon } from "@/components/icons";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { useLookup, useRefs } from "@/components/finance/RefsContext";
import { buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";
import { MONTH_NAMES, parseYm, shortDate, type YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { categoryExpensesAction } from "@/server/transactions-actions";
import { donutSlice } from "../reports/chartMath";
import { TransactionDrawer } from "../transactions/TransactionDrawer";
import { categoryFamily, categoryReportHref, sharePercent, TOP_COUNT, topSlices, type TopRow, type TopSlice } from "./top-expenses";
import { money } from "./values";
import { WidgetFrame, type Fold } from "./WidgetFrame";

const GRAY = "9ca3af";

type Props = { title: string; rows: TopRow[]; month: YearMonth; today: string; hidden: boolean; compact: boolean; fold: Fold };

/** Key of a row in state: `null` (Sem categoria) is a category too. */
const keyOf = (id: number | null) => String(id);

/**
 * "Maiores gastos": the list shows the biggest categories and the ring all of them. Pointing at (or tabbing to) a slice or a
 * row highlights that category in both and shows its figures in the middle of the ring; a click opens its month in a sheet.
 */
export function TopExpensesWidget({ title, rows, month, today, hidden, compact, fold }: Props) {
  const refs = useLookup();
  const [active, setActive] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const slices = topSlices(rows);
  const nameOf = (id: number | null) => refs.category(id)?.name ?? "Sem categoria";
  const openSlice = slices.find((s) => keyOf(s.id) === opened) ?? null;

  // Mouse and keyboard highlight; a tap (no hover on phones) only opens.
  const highlight = (key: string) => ({
    onPointerEnter: (e: PointerEvent) => e.pointerType !== "touch" && setActive(key),
    onPointerLeave: (e: PointerEvent) => e.pointerType !== "touch" && setActive((current) => (current === key ? null : current)),
    onFocus: (e: FocusEvent<Element>) => e.currentTarget.matches(":focus-visible") && setActive(key),
    onBlur: () => setActive((current) => (current === key ? null : current)),
  });

  return (
    <WidgetFrame title={title} fold={fold} compact={compact}>
      {slices.length === 0 ? (
        <p className="py-8 text-center text-[14.5px] text-ink-muted">Sem gastos neste mês.</p>
      ) : (
        // Sized by the card, not the screen: in a narrow card the ring shrinks (down to 132px) so the names fit.
        <div className="@container">
        <div className="flex flex-col items-center justify-between gap-6 @[360px]:flex-row @[360px]:gap-5 @[480px]:gap-10">
          {/* Each row keeps the old height: the padding takes the place of the spacing between rows. */}
          <ul className={cx("-my-1 w-full min-w-0 @[360px]:flex-1 @[360px]:max-w-[440px]", compact ? "" : "space-y-1.5")}>
            {slices.slice(0, TOP_COUNT).map((s) => {
              const cat = refs.category(s.id);
              const key = keyOf(s.id);
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${nameOf(s.id)}: ${money(s.total, hidden)}, ${sharePercent(s.share)} das despesas do mês`}
                    onClick={() => setOpened(key)}
                    {...highlight(key)}
                    className={cx("-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1 text-left text-[14.5px] transition-colors hover:bg-surface-muted", active === key && "bg-surface-muted")}
                  >
                    <CategoryMark color={cat?.color} icon={cat?.icon} size={40} />
                    <span title={nameOf(s.id)} className="min-w-0 flex-1 truncate text-ink">
                      {nameOf(s.id)}
                    </span>
                    <span className="num text-right whitespace-nowrap">
                      <span className="block font-medium text-ink">{money(s.total, hidden)}</span>
                      <span className="block text-[13px] text-ink-muted">{sharePercent(s.share)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Donut slices={slices} active={active} hidden={hidden} nameOf={nameOf} colorOf={(id) => refs.category(id)?.color ?? GRAY} onOpen={setOpened} highlight={highlight} />
        </div>
        </div>
      )}
      <div className={cx("mt-auto flex justify-end", compact ? "pt-3" : "pt-6")}>
        <Link href={`/relatorios?mes=${month}`} className={buttonClasses("secondary", "sm")}>
          Ver relatório completo <ChevronRightIcon aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      <Dialog
        open={openSlice !== null}
        onClose={() => setOpened(null)}
        variant="side"
        size="sm"
        title={
          openSlice ? (
            <span className="flex items-center gap-3">
              <CategoryMark color={refs.category(openSlice.id)?.color ?? GRAY} icon={refs.category(openSlice.id)?.icon} size={40} />
              <span className="min-w-0 break-words">{nameOf(openSlice.id)}</span>
            </span>
          ) : null
        }
        description={`Despesas de ${MONTH_NAMES[parseYm(month).month - 1].toLowerCase()} de ${parseYm(month).year}`}
      >
        {openSlice ? <CategoryDetails key={keyOf(openSlice.id)} slice={openSlice} month={month} today={today} hidden={hidden} /> : null}
      </Dialog>
    </WidgetFrame>
  );
}

const OUTER = 90;
const INNER = 60;

type Highlight = (key: string) => { onPointerEnter: (e: PointerEvent) => void; onPointerLeave: (e: PointerEvent) => void; onFocus: (e: FocusEvent<Element>) => void; onBlur: () => void };

type DonutProps = { slices: TopSlice[]; active: string | null; hidden: boolean; nameOf: (id: number | null) => string; colorOf: (id: number | null) => string; onOpen: (key: string) => void; highlight: Highlight };

/** The ring: one tab stop, arrows move between slices, Enter or Space opens one. */
function Donut({ slices, active, hidden, nameOf, colorOf, onOpen, highlight }: DonutProps) {
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = useState(0);
  const current = slices.find((s) => keyOf(s.id) === active) ?? null;
  const tabStop = Math.min(focusIndex, slices.length - 1);

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const moves: Record<string, number> = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: slices.length - 1 };
    if (e.key in moves) {
      e.preventDefault();
      const next = (moves[e.key] + slices.length) % slices.length;
      setFocusIndex(next);
      paths.current[next]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen(keyOf(slices[i].id));
    }
  };

  return (
    // 100cqw is the card's content width: the list keeps about 280px (a 14-letter name, the value and the mark).
    <div className="@container/ring relative size-[180px] shrink-0 @[360px]:size-[clamp(132px,calc(100cqw-280px),180px)]">
      <svg viewBox={`${-OUTER} ${-OUTER} ${2 * OUTER} ${2 * OUTER}`} role="group" aria-label="Gráfico dos gastos por categoria" className="size-full overflow-visible">
        {slices.map((s, i) => {
          const key = keyOf(s.id);
          const on = key === active;
          return (
            <path
              key={key}
              ref={(el) => {
                paths.current[i] = el;
              }}
              d={donutSlice(OUTER, INNER, s.from, s.to)}
              fill={`#${colorOf(s.id)}`}
              strokeWidth={slices.length > 1 ? 1.5 : 0}
              role="button"
              tabIndex={i === tabStop ? 0 : -1}
              aria-haspopup="dialog"
              aria-label={`${nameOf(s.id)}: ${money(s.total, hidden)}, ${sharePercent(s.share)} das despesas do mês`}
              onClick={() => onOpen(key)}
              onKeyDown={(e) => onKeyDown(e, i)}
              {...highlight(key)}
              onFocus={(e) => {
                setFocusIndex(i);
                highlight(key).onFocus(e);
              }}
              // Scaling from the center (0,0 here) pushes the slice out.
              style={{ transform: on ? "scale(1.07)" : undefined }}
              className={cx("cursor-pointer stroke-surface outline-none transition-[transform,opacity] duration-150", current && !on && "opacity-45")}
            />
          );
        })}
      </svg>
      {/* Figures of the highlighted category, in the hole of the ring (the list and the labels carry them for screen readers). */}
      {current ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-[20%] grid place-content-center text-center">
          <span className="block max-w-[62cqw] truncate text-[clamp(11px,7cqw,12.5px)] leading-4 text-ink-muted">{nameOf(current.id)}</span>
          <span className="num mt-0.5 block text-[clamp(12px,8.4cqw,14px)] leading-5 font-semibold whitespace-nowrap text-ink">{money(current.total, hidden)}</span>
          <span className="num block text-[clamp(11px,7cqw,12.5px)] leading-4 text-ink-muted">{sharePercent(current.share)}</span>
        </div>
      ) : null}
    </div>
  );
}

type Loaded = { key: string; rows: Transaction[] | null; error: string | null };

/** The month of one category in the sheet: total, share and its lançamentos, each one opening the lançamento drawer. */
function CategoryDetails({ slice, month, today, hidden }: { slice: TopSlice; month: YearMonth; today: string; hidden: boolean }) {
  const refs = useLookup();
  // The context value (stable between renders), unlike the lookup built on each render.
  const loadedRefs = useRefs();
  const family = categoryFamily(slice.id, refs.categories);
  const key = `${month}:${family.join(",")}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const headingId = useId();

  const load = useEffectEvent(() => categoryExpensesAction(month, family));
  // Every write refreshes the root layout, which hands out new refs: reading again keeps the list current after an edit.
  useEffect(() => {
    let alive = true;
    void load().then((r) => alive && setLoaded(r.ok ? { key, rows: r.data, error: null } : { key, rows: null, error: r.error }));
    return () => {
      alive = false;
    };
  }, [key, loadedRefs]);

  const rows = loaded?.key === key ? loaded.rows : null;
  const error = loaded?.key === key ? loaded.error : null;
  const originOf = (t: Transaction) => (t.card_id ? (refs.card(t.card_id)?.name.trim() ?? "Cartão arquivado") : (refs.account(t.account_id)?.name.trim() ?? "Conta arquivada"));

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <dt className="text-[13px] text-ink-muted">Total no mês</dt>
          <dd className="num mt-0.5 text-[20px] leading-7 font-semibold tracking-tight text-ink">{money(slice.total, hidden)}</dd>
        </div>
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <dt className="text-[13px] text-ink-muted">Das despesas do mês</dt>
          <dd className="num mt-0.5 text-[20px] leading-7 font-semibold tracking-tight text-ink">{sharePercent(slice.share)}</dd>
        </div>
      </dl>

      <section aria-labelledby={headingId} aria-busy={rows === null && !error}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 id={headingId} className="text-[15px] font-semibold text-ink">
            Lançamentos{rows ? <span className="num font-normal text-ink-muted"> ({rows.length})</span> : null}
          </h3>
          <Link href={categoryReportHref(month, family)} className="inline-flex items-center gap-1 text-[14px] font-medium text-ink-muted hover:text-ink hover:underline">
            Ver no relatório <ChevronRightIcon aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
        {error ? (
          <p role="alert" className="py-6 text-center text-[14px] text-danger">
            {error}
          </p>
        ) : rows === null ? (
          <p className="flex items-center justify-center gap-2 py-8 text-[14px] text-ink-muted">
            <Spinner /> Carregando lançamentos…
          </p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-[14px] text-ink-muted">Nenhum lançamento nesta categoria.</p>
        ) : (
          <ul className="-mx-2">
            {rows.map((t) => {
              const sub = t.category_id !== slice.id ? refs.category(t.category_id)?.name : null;
              // Card purchases count on the day they were made, as in the widget.
              const day = t.card_id ? t.purchase_date : t.date;
              return (
                <li key={t.id}>
                  <button type="button" aria-haspopup="dialog" onClick={() => setTransaction(t)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-muted">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-medium text-ink">
                        {t.description}
                        {t.installment_total ? <span className="font-normal text-ink-muted"> ({t.installment_number}/{t.installment_total})</span> : null}
                      </span>
                      <span className="block truncate text-[13px] text-ink-muted">{[shortDate(day), originOf(t), sub, t.card_id || t.paid ? null : "não paga"].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="num shrink-0 text-[14.5px] font-medium whitespace-nowrap text-ink">{money(Math.abs(t.amount_cents), hidden)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <TransactionDrawer transaction={transaction} onClose={() => setTransaction(null)} today={today} />
    </div>
  );
}
