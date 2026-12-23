import Link from "next/link";
import { YelActor } from "@/components/brand/YelActor";
import { PartMark } from "@/components/finance/PartMark";
import { ChevronRightIcon, PlusIcon } from "@/components/icons";
import { useComposer } from "@/components/finance/Composer";
import { Button, buttonClasses } from "@/components/ui/Button";
import { monthOf, type IsoDate } from "@/domain/dates";
import { cx } from "@/lib/cx";
import type { BudgetView } from "@/server/api/budget";
import { shortMoney } from "../reserve/status";
import { budgetHref, FREE_SLUG, NONE_SLUG } from "./links";
import { coveredText, PartBar, partText, pendingText, slicesOf, usageText, type Slice } from "./parts";

/** The expenses still waiting for a part and one card for each place of the month. */
export function PartsCard({ budget, today }: { budget: BudgetView; today: IsoDate }) {
  const { month, free, unplaced_cents: unplaced } = budget;
  const slices = slicesOf(budget);
  const { create } = useComposer();
  // A new lançamento is dated today, so only the current month offers it.
  const current = month === monthOf(today);
  return (
    <>
      {unplaced > 0 ? (
        <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl bg-accent-soft px-5 py-3.5 sm:px-7">
          <YelActor scene="think" size={56} />
          <div className="num min-w-0 flex-1 basis-56">
            <h2 className="text-[15.5px] leading-6 font-semibold text-ink">{shortMoney(unplaced)} em gastos ainda sem parte</h2>
            <p className="text-[14px] leading-5 text-ink-muted">Escolha a parte de cada um para eles contarem no orçamento.</p>
          </div>
          <Link href={budgetHref(month, today, NONE_SLUG)} className={buttonClasses("primary", "md", "max-sm:w-full")}>
            Escolher partes
          </Link>
        </section>
      ) : null}
      <section>
        <h2 className="sr-only">Suas partes</h2>
        <ul className="grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
          {slices.map((slice) => (
            <li key={slice.id ?? FREE_SLUG} className={cx("min-w-0", slice.id === null && lastSpan(slices.length))}>
              <PartCard slice={slice} href={budgetHref(month, today, slice.id ?? FREE_SLUG)} note={slice.id === null && free.covered_cents > 0 ? coveredText(free.covered_cents) : null} onAdd={current ? () => create("expense", { place: slice.id ?? "free" }) : null} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** The last card takes what is left of its row, so the grid has no hole. */
const lastSpan = (count: number) => cx(count % 2 === 1 && "sm:col-span-2", ["xl:col-span-1", "xl:col-span-3", "xl:col-span-2"][count % 3]);

/** The whole card opens the lançamentos of the part; only the name is the link, so it reads short. "Lançar" stays above it. */
function PartCard({ slice: { icon, color, name, kind, status }, href, note, onAdd }: { slice: Slice; href: string; note: string | null; onAdd: (() => void) | null }) {
  const committed = pendingText(kind, status);
  return (
    <div className="group @container relative h-full rounded-3xl border border-line bg-surface p-4 transition-colors sm:p-5 hover:border-line-strong hover:bg-surface-muted">
      {/* A card that takes a whole row puts the bar beside the value. */}
      <div className="flex flex-col gap-x-10 gap-y-2.5 @2xl:h-full @2xl:flex-row @2xl:items-center @2xl:pr-10">
        {/* Phones: name and value share a line, so many parts stay a short list. */}
        <div className="shrink-0 max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-3">
          <div className="flex min-w-0 items-center gap-3 sm:pr-8">
            <PartMark icon={icon} color={color} size={40} />
            <h3 className="min-w-0 flex-1 text-[15.5px] leading-5 font-semibold break-words text-ink">
              <Link href={href} className="after:absolute after:inset-0 after:rounded-3xl">
                {name}
              </Link>
            </h3>
          </div>
          <p className="num text-[16px] leading-6 whitespace-nowrap sm:mt-3.5 sm:text-[20px] sm:leading-7 font-semibold tracking-tight text-ink">{partText(kind, status)}</p>
        </div>
        <div className="min-w-0 flex-1">
          <PartBar label={name} status={status} color={color} saving={kind === "saving"} />
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <p className="num flex min-h-9 min-w-0 flex-wrap content-center gap-x-3 text-[13.5px] leading-5 text-ink-muted">
              <span>{usageText(kind, status)}</span>
              {committed ? <span>{committed}</span> : null}
              {note ? <span>{note}</span> : null}
            </p>
            {onAdd ? (
              <Button size="sm" icon={PlusIcon} aria-label={`Lançar em ${name}`} className="z-10" onClick={onAdd}>
                Lançar
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <ChevronRightIcon aria-hidden="true" className="absolute top-[30px] right-5 size-5 text-ink-subtle max-sm:hidden transition-transform group-hover:translate-x-0.5 @2xl:top-1/2 @2xl:-translate-y-1/2" />
    </div>
  );
}
