import Link from "next/link";
import { PartMark } from "@/components/finance/PartMark";
import { Tooltip } from "@/components/ui/Tooltip";
import type { IsoDate } from "@/domain/dates";
import { cx } from "@/lib/cx";
import type { BudgetView } from "@/server/api/budget";
import { shortMoney } from "../reserve/status";
import { budgetHref, FREE_SLUG } from "./links";
import { BarFills, partText, partTones, pendingText, slicesOf, usageText } from "./parts";

/** Up to this many, even the smallest part has room for its icon on a phone. */
const ROOMY_PARTS = 8;

/** The whole month in one bar: each part takes its share of the total and fills up as it is used. Icon and name show where they fit; the rest is in the tooltip and in the cards. */
export function SplitBar({ budget, today, className }: { budget: BudgetView; today: IsoDate; className?: string }) {
  const slices = slicesOf(budget).filter(({ status: s }) => s.limit_cents > 0 || s.used_cents > 0 || s.pending_cents > 0);
  return (
    <ul aria-label="Como o mês está dividido" className={cx("flex gap-[3px]", className)}>
      {slices.map(({ id, icon, color, name, kind, status }) => {
        const tones = partTones(color);
        const committed = pendingText(kind, status);
        return (
          <li key={id ?? FREE_SLUG} className={cx("group basis-0", slices.length > ROOMY_PARTS ? "min-w-2" : "min-w-5")} style={{ flexGrow: Math.max(0, status.limit_cents) }}>
            <Tooltip
              content={
                <span className="num block">
                  <strong className="block text-[13px] font-semibold">{name}</strong>
                  <span className="block">{partText(kind, status)}</span>
                  <span className="block">{usageText(kind, status)}</span>
                  {committed ? <span className="block">{committed}</span> : null}
                </span>
              }
            >
              <Link href={budgetHref(budget.month, today, id ?? FREE_SLUG)} aria-label={`${name}: ${partText(kind, status)}. ${usageText(kind, status)}${committed ? `. ${committed}` : ""}`} className="@container block h-full min-h-14 rounded-lg">
                <span className="relative block h-5 overflow-hidden rounded-[6px] transition-[filter] group-first:rounded-l-full group-last:rounded-r-full group-hover:brightness-95 dark:group-hover:brightness-115" style={{ background: tones.track }}>
                  <BarFills kind={kind} status={status} tones={tones} />
                </span>
                <span className="mt-2.5 flex items-center gap-2">
                  <PartMark icon={icon} color={color} size={20} className="@max-[1.25rem]:hidden @min-[1.75rem]:hidden" />
                  <PartMark icon={icon} color={color} size={28} className="@max-[1.75rem]:hidden" />
                  <span className="hidden min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink @min-[6rem]:block">{name}</span>
                  <span className="num hidden text-[13.5px] pr-3 text-ink-muted @min-[12rem]:block">{shortMoney(Math.max(0, status.limit_cents))}</span>
                </span>
              </Link>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}
