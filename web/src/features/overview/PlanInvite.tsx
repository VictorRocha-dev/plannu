import Link from "next/link";
import { ChevronRightIcon } from "@/components/icons";
import { NavIcon } from "@/components/layout/NavIcon";
import { cx } from "@/lib/cx";

const PLANS = {
  budget: { href: "/orcamento", title: "Criar orçamento", text: "Organize quanto vai para cada parte do mês." },
  reserve: { href: "/reserva", title: "Criar reserva", text: "Guarde aos poucos para os imprevistos." },
};

/** Quiet line in the place of a plan that does not exist yet. */
export function PlanInvite({ plan, compact }: { plan: keyof typeof PLANS; compact: boolean }) {
  const { href, title, text } = PLANS[plan];
  return (
    <Link href={href} className={cx("group flex items-center gap-3.5 rounded-3xl border border-line bg-surface transition-colors hover:bg-surface-muted", compact ? "px-4 py-3" : "px-5 py-4 sm:px-7")}>
      <NavIcon page={plan} active={false} className="size-6 shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-6 font-semibold text-ink">{title}</span>
        <span className="block text-[13.5px] leading-5 text-ink-muted">{text}</span>
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
