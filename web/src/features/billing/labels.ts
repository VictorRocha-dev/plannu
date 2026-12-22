import { brDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { BillingOverview } from "@/server/api/billing";
import { PLANS, type PlanId } from "./pricing";

// pt-BR texts of the billing screens.

export type BillingTone = "accent" | "neutral" | "signal" | "danger";

/** 15/01/2027 → 15/01. */
export const dayMonth = (date: string) => brDate(date).slice(0, 5);

/** The last day the user keeps full access after canceling: the end of the paid period. */
export const accessUntil = (o: Pick<BillingOverview, "periodEndsOn">): string | null => o.periodEndsOn;

/** "Ativa até 15/01", "Pagamento pendente", "Cancelada"... */
export function statusSummary(o: BillingOverview): { badge: string; title: string; detail: string; tone: BillingTone } {
  switch (o.status) {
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

/** By the Asaas status of a charge; a status that is not here is shown as it came. */
export const PAYMENT_STATUS: Record<string, { label: string; tone: BillingTone }> = {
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

export const PAYMENT_METHOD: Record<string, string> = {
  UNDEFINED: "A escolher",
  PIX: "Pix",
  BOLETO: "Boleto",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  TRANSFER: "Transferência",
  DEPOSIT: "Depósito",
};

/** Cookie that hides the banner for the rest of the day (read on the server, so it never flashes). */
export const BANNER_COOKIE = "plannu-billing-banner";

/** The slim banner above the app: the read-only mode of a subscription that ended. Null when there is nothing to say (and for an account that never paid, which has its own page). */
export function bannerOf(o: Pick<BillingOverview, "status" | "access">): { kind: "read_only"; text: string } | null {
  if (o.status === "none") return null;
  return o.access === "read_only" ? { kind: "read_only", text: "Assinatura vencida: modo somente leitura" } : null;
}
