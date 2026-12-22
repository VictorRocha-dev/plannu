import { billingStore } from "@/server/billing/runtime";
import { handleWebhookRequest } from "@/server/billing/webhook";

// Asaas webhook (configured in the Asaas panel, see docs/billing.md). Public in the proxy: Asaas has no session; the
// `asaas-access-token` header is checked against ASAAS_WEBHOOK_TOKEN instead.
export async function POST(request: Request) {
  return handleWebhookRequest(request, { token: process.env.ASAAS_WEBHOOK_TOKEN, getStore: billingStore });
}
