import { brDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { AsaasBillingType, AsaasPaymentStatus } from "@/server/billing/asaas";
import type { BillingOverview } from "@/server/billing/service";
import { PLANS, type PlanId } from "./pricing";

// pt-BR texts of the billing screens.

export type BillingTone = "accent" | "neutral" | "signal" | "danger";

/** 15/01/2027 → 15/01. */
export const dayMonth = (date: string) => brDate(date).slice(0, 5);

/** The last day the user keeps full access after canceling: the paid period or the trial, whichever ends later. */
export const accessUntil = (o: Pick<BillingOverview, "periodEndsOn" | "trialEndsOn">): string | null =>
  [o.periodEndsOn, o.trialEndsOn].filter((d): d is string => Boolean(d)).sort().pop() ?? null;

export const daysText = (days: number) => (days === 1 ? "1 dia" : `${days} dias`);

/** "Teste grátis: faltam 5 dias", "Ativa até 15/01", "Pagamento pendente", "Cancelada"... */
export function statusSummary(o: BillingOverview): { badge: string; title: string; detail: string; tone: BillingTone } {
  switch (o.status) {
    case "trialing":
      if (o.access === "full") {
        const left = o.trialDaysLeft ?? 0;
        return {
          badge: "Teste grátis",
          title: left === 0 ? "Teste grátis: termina hoje" : `Teste grátis: ${left === 1 ? "falta" : "faltam"} ${daysText(left)}`,
          detail: o.trialEndsOn ? `Seu teste vai até ${brDate(o.trialEndsOn)}. Assine para continuar editando depois disso.` : "Assine para continuar editando depois do teste.",
          tone: "accent",
        };
      }
      return { badge: "Somente leitura", title: "Teste encerrado", detail: "Seus dados estão em modo somente leitura. Assine para voltar a editar.", tone: "danger" };
    case "active":
      return {
        badge: "Ativa",
        title: o.periodEndsOn ? `Ativa até ${dayMonth(o.periodEndsOn)}` : "Ativa",
        detail: "Tudo liberado. A renovação é automática.",
        tone: "accent",
      };
    case "past_due":
      return {
        badge: o.access === "full" ? "Pagamento pendente" : "Somente leitura",
        title: "Pagamento pendente",
        detail: o.access === "full" ? "A última cobrança venceu. Pague para não perder a edição dos dados." : "A cobrança venceu e seus dados estão em modo somente leitura. Pague para voltar a editar.",
        tone: o.access === "full" ? "signal" : "danger",
      };
    case "canceled": {
      const until = accessUntil(o);
      return o.access === "full"
        ? { badge: "Cancelada", title: "Cancelada", detail: `Sem novas cobranças. Você continua usando${until ? ` até ${brDate(until)}` : " até o fim do período"}.`, tone: "neutral" }
        : { badge: "Somente leitura", title: "Cancelada", detail: "Seus dados estão em modo somente leitura. Assine de novo para voltar a editar.", tone: "danger" };
    }
    case "comp":
      return { badge: "Cortesia", title: "Cortesia", detail: "Acesso completo, sem cobrança.", tone: "accent" };
    default:
      return { badge: "Somente leitura", title: "Vencida", detail: "Seus dados estão em modo somente leitura. Assine para voltar a editar.", tone: "danger" };
  }
}

export const planText = (plan: PlanId) =>
  plan === "yearly" ? `Anual · ${formatBRL(PLANS.yearly.chargeCents)}/ano` : `Mensal · ${formatBRL(PLANS.monthly.chargeCents)}/mês`;

export const PAYMENT_STATUS: Record<AsaasPaymentStatus, { label: string; tone: BillingTone }> = {
  PENDING: { label: "Aguardando pagamento", tone: "signal" },
  RECEIVED: { label: "Pago", tone: "accent" },
  CONFIRMED: { label: "Pago", tone: "accent" },
  RECEIVED_IN_CASH: { label: "Pago", tone: "accent" },
  OVERDUE: { label: "Vencido", tone: "danger" },
  REFUNDED: { label: "Estornado", tone: "neutral" },
  REFUND_REQUESTED: { label: "Estorno em andamento", tone: "neutral" },
  REFUND_IN_PROGRESS: { label: "Estorno em andamento", tone: "neutral" },
  CHARGEBACK_REQUESTED: { label: "Contestado", tone: "danger" },
  CHARGEBACK_DISPUTE: { label: "Contestado", tone: "danger" },
  AWAITING_CHARGEBACK_REVERSAL: { label: "Contestado", tone: "danger" },
  DUNNING_REQUESTED: { label: "Em cobrança", tone: "danger" },
  DUNNING_RECEIVED: { label: "Pago", tone: "accent" },
  AWAITING_RISK_ANALYSIS: { label: "Em análise", tone: "signal" },
};

export const PAYMENT_METHOD: Record<AsaasBillingType, string> = {
  UNDEFINED: "A escolher",
  PIX: "Pix",
  BOLETO: "Boleto",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  TRANSFER: "Transferência",
  DEPOSIT: "Depósito",
};

export type BannerKind = "trial" | "read_only";

/** Cookie that hides the banner for the rest of the day (read on the server, so it never flashes). */
export const BANNER_COOKIE = "plannu-billing-banner";

/** The slim banner above the app: the trial running out, or the read-only mode. Null when there is nothing to say. */
export function bannerOf(o: Pick<BillingOverview, "status" | "access" | "trialDaysLeft">): { kind: BannerKind; text: string } | null {
  if (o.access === "read_only") return { kind: "read_only", text: "Assinatura vencida: modo somente leitura" };
  if (o.status === "trialing") {
    const left = o.trialDaysLeft ?? 0;
    return { kind: "trial", text: left === 0 ? "Seu teste termina hoje" : `Seu teste termina em ${daysText(left)}` };
  }
  return null;
}
