import type { YelScene } from "@/components/brand/YelActor";
import { MONTH_NAMES, monthOf, parseYm, type IsoDate, type YearMonth } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import { milestonesOf, reachedMilestone, reserveMood, reserveProgress, type ReserveMood, type ReservePlan } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import type { Reserve, ReserveInput } from "@/server/api/reserve";

// What the reserve page and the dashboard card both show, read from the domain functions.

/** What Yel does while nothing else is going on. */
export const MOOD_SCENES: Record<ReserveMood, YelScene> = { empty: "sleep", starting: "box", growing: "grow", almost: "box", done: "cheer" };

/** "R$ 15.000", with the cents only when there are some. */
export const shortMoney = (cents: number) => formatBRL(cents).replace(/,00$/, "");

/** Linked accounts that can still take money: an archived one keeps its balance but is in no form. */
export const linkedAccounts = ({ plan }: Reserve, accounts: Account[]) => accounts.filter((a) => plan.account_ids.includes(a.id));

/** `seen`: milestone just celebrated on this screen, before the server's answer. */
export function reserveStatus({ plan, current_cents: current }: Reserve, seen = 0) {
  const milestones = milestonesOf(plan, current);
  const reached = reachedMilestone(milestones);
  const next = milestones.find((m) => m.state === "current");
  const share = reserveProgress(current, plan.target_cents);
  return {
    milestones,
    /** Highest step reached; 0 when none. */
    reached,
    mood: reserveMood(current, plan.target_cents),
    share,
    /** Rounded down: 100 only when it is complete. */
    percent: Math.floor(share * 100),
    next: next ? { cents: next.cents, share: reserveProgress(current - reached, next.cents - reached) } : null,
    /** Milestone waiting for its celebration; 0 when none. */
    celebrating: reached > Math.max(plan.celebrated_cents, seen) ? reached : 0,
  };
}

/** Where the person is on the way to the next step, always by what was done and never by what is missing. */
export function nextStepText({ next, reached }: Pick<ReturnType<typeof reserveStatus>, "next" | "reached">, target: number) {
  if (!next) return "Você chegou lá. Agora é só deixar render.";
  const { cents, share } = next;
  if (cents === target) {
    if (share < 0.25) return "Próxima etapa: a reserva completa.";
    if (share < 0.5) return "Você já está na última etapa.";
    return share < 0.75 ? "Você já passou da metade da última etapa." : "A reserva completa está logo ali.";
  }
  const step = shortMoney(cents);
  if (share < 0.25) return `${reached ? "Próxima" : "Primeira"} etapa: ${step}.`;
  if (share < 0.5) return `Você já está a caminho dos ${step}.`;
  return share < 0.75 ? `Você já passou da metade do caminho até os ${step}.` : `Os ${step} estão logo ali.`;
}

/** "Reserva completa!" or "Etapa de R$ 15.000 conquistada!" */
export const conqueredText = (cents: number, target: number) => (cents >= target ? "Reserva completa!" : `Etapa de ${shortMoney(cents)} conquistada!`);

/** The saved plan as the action takes it. An end month that has passed is no longer valid, so it is dropped. */
export function toInput(plan: ReservePlan, today: IsoDate): ReserveInput {
  const expired = plan.plan_mode === "date" && !(plan.target_month && plan.target_month > monthOf(today));
  return {
    target_cents: plan.target_cents,
    extra_cents: plan.extra_cents,
    account_ids: plan.account_ids,
    yield_kind: plan.yield_kind,
    cdi_share: plan.cdi_share,
    cdi_rate: plan.cdi_rate,
    fixed_rate: plan.fixed_rate,
    plan_mode: expired ? "monthly" : plan.plan_mode,
    monthly_cents: plan.monthly_cents,
    target_month: expired ? null : plan.target_month,
    milestones: plan.milestones,
  };
}

/** "2029-03" → "março de 2029". */
export const monthText = (value: YearMonth) => {
  const { year, month } = parseYm(value);
  return `${MONTH_NAMES[month - 1].toLowerCase()} de ${year}`;
};
