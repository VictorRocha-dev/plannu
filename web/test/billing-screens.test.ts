import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BillingOverview, PaymentEntry, PendingPayment } from "@/server/api/billing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/assinatura" }));
vi.mock("@/server/api/billing-actions", () => ({
  subscribeAction: vi.fn(),
  changeMethodAction: vi.fn(),
  refreshBillingAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
}));

const { PaymentPanel } = await import("@/features/billing/pay/PaymentPanel");
const { Pending } = await import("@/features/billing/pay/Pending");
const { SubscriptionView } = await import("@/features/billing/SubscriptionView");
const { PlanInactiveCard } = await import("@/features/billing/PlanInactiveCard");

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

const overview = (patch: Partial<BillingOverview> = {}): BillingOverview => ({
  status: "none" as BillingOverview["status"],
  access: "read_only",
  courtesy: null,
  courtesyEndsOn: null,
  plan: null,
  method: null,
  card: null,
  periodEndsOn: null,
  nextCharge: null,
  nextPlan: null,
  hasCustomer: false,
  canCancel: false,
  awaitingPayment: false,
  plans: [],
  pending: null,
  ...patch,
});

const pix: PendingPayment = { id: "p1", method: "pix", plan: "monthly", cents: 1990, dueDate: "2027-01-10", status: "waiting", pix: { qrCodePng: "AAAA", copyPaste: "000201", expiresAt: null }, boleto: null };
const boleto: PendingPayment = { ...pix, id: "b1", method: "boleto", pix: null, boleto: { digitableLine: "34191.79001 01043.510047 91020.150008 1 99990000001990", pdfUrl: "https://pay.example/boleto.pdf" } };

describe("payment panel", () => {
  it("offers the known plans when the API lists none, with the yearly saving", () => {
    const out = text(renderToStaticMarkup(createElement(PaymentPanel, { overview: overview(), holderName: "Maria" })));
    expect(out).toContain("Mensal");
    expect(out).toContain("Anual");
    expect(out).toContain("economize 17%");
    expect(out).toContain("cobrado R$ 199,00 por ano");
    expect(out).toContain("Gerar Pix");
    expect(out).toContain("Pagamento processado pelo Asaas");
  });

  it("starts the payer's name with the person's name and keeps the card fields out until the card is chosen", () => {
    const html = renderToStaticMarkup(createElement(PaymentPanel, { overview: overview(), holderName: "Maria Souza" }));
    expect(html).toContain('value="Maria Souza"');
    expect(html).not.toContain("cc-number");
  });

  it("in change mode there is no plan to choose", () => {
    const out = text(renderToStaticMarkup(createElement(PaymentPanel, { overview: overview({ status: "active", plan: "yearly" }), holderName: "Ana", mode: "change" })));
    expect(out).not.toContain("economize");
    expect(out).toContain("Forma de pagamento");
  });

  it("keeps the plan of a payment still waiting and shows the waiting Pix instead of the form", () => {
    const out = text(renderToStaticMarkup(createElement(PaymentPanel, { overview: overview({ pending: pix }), holderName: "Ana" })));
    expect(out).toContain("Esperando o pagamento");
    expect(out).not.toContain("Gerar Pix");
  });
});

describe("pending payments", () => {
  it("a Pix shows the value, the QR code with a text alternative and the way to copy it", () => {
    const html = renderToStaticMarkup(createElement(Pending, { payment: pix, onChoose: () => undefined, onRenew: async () => undefined }));
    expect(html).toContain('alt="QR Code do Pix"');
    expect(html).toContain("data:image/png;base64,AAAA");
    expect(text(html)).toContain("R$ 19,90");
    expect(text(html)).toContain("Copiar código do Pix");
    expect(text(html)).toContain("Trocar a forma de pagamento");
  });

  it("a Pix whose code could not be read says so, and does not claim that it expired", () => {
    const html = text(renderToStaticMarkup(createElement(Pending, { payment: { ...pix, pix: null }, onChoose: () => undefined, onRenew: async () => undefined })));
    expect(html).toContain("Não conseguimos mostrar o código do Pix");
    expect(html).toContain("Tentar de novo");
    expect(html).not.toContain("expirou");
  });

  it("a boleto shows the due date, keeps each group of digits whole and links the PDF to a new tab", () => {
    const html = renderToStaticMarkup(createElement(Pending, { payment: boleto, onChoose: () => undefined, onRenew: async () => undefined }));
    expect(text(html)).toContain("vence em 10 de janeiro");
    expect(html).toContain('<span class="whitespace-nowrap">34191.79001</span>');
    expect(html).toContain('href="https://pay.example/boleto.pdf"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(text(html)).toContain("até 3 dias úteis");
  });

  it("a boleto without a PDF has no download link", () => {
    const html = renderToStaticMarkup(createElement(Pending, { payment: { ...boleto, boleto: { digitableLine: "1 2", pdfUrl: null } }, onChoose: () => undefined, onRenew: async () => undefined }));
    expect(html).not.toContain("Baixar em PDF");
  });

  it("says until when the code works, with the year, only when Asaas said it", () => {
    const show = (expiresAt: string | null) => text(renderToStaticMarkup(createElement(Pending, { payment: { ...pix, pix: { ...pix.pix!, expiresAt } }, onChoose: () => undefined, onRenew: async () => undefined })));
    expect(show("2027-12-23T02:59:59Z")).toContain("Até 22/12/2027 às 23:59");
    expect(show(null)).not.toContain("Este código");
  });

  it("a card in analysis asks to wait and never shows a Pix", () => {
    const html = text(renderToStaticMarkup(createElement(Pending, { payment: { ...pix, method: "credit_card", status: "in_analysis", pix: null }, onChoose: () => undefined, onRenew: async () => undefined })));
    expect(html).toContain("Estamos analisando o pagamento");
    expect(html).not.toContain("Pix");
  });
});

const entry = (patch: Partial<PaymentEntry>): PaymentEntry => ({ id: "x", dueDate: "2027-01-10", paidOn: null, cents: 1990, status: "PENDING", method: "PIX", description: null, invoiceUrl: "https://pay.example/i", receiptUrl: "https://pay.example/r", ...patch });

describe("subscription screen", () => {
  const view = (o: BillingOverview, history: PaymentEntry[] = [], unavailable = false) => text(renderToStaticMarkup(createElement(SubscriptionView, { overview: o, history, historyUnavailable: unavailable, holderName: "Ana" })));

  it("an active subscription shows the next charge and the actions, not the payment form", () => {
    const out = view(overview({ status: "active", access: "full", plan: "monthly", method: "credit_card", card: { brand: "VISA", last4: "4242" }, periodEndsOn: "2027-01-15", nextCharge: { date: "2027-01-15", cents: 1990 }, canCancel: true }));
    expect(out).toContain("Ativa até 15/01");
    expect(out).toContain("R$ 19,90 em 15/01/2027");
    expect(out).toContain("Visa final 4242");
    expect(out).toContain("Trocar de plano");
    expect(out).toContain("Cancelar assinatura");
    expect(out).not.toContain("Ativar o plano");
  });

  it("an account that never paid is invited to activate and sees no change or cancel action", () => {
    const out = view(overview());
    expect(out).toContain("Ativar o plano");
    expect(out).toContain("Nenhum plano escolhido");
    expect(out).toContain("Nenhuma cobrança agendada");
    expect(out).toContain("Nenhuma ainda");
    expect(out).not.toContain("Trocar de plano");
    expect(out).not.toContain("Cancelar assinatura");
    expect(out).toContain("Nenhum pagamento ainda");
  });

  it("a waiting payment is called open and a plan change is announced for the next charge", () => {
    expect(view(overview({ pending: pix }))).toContain("Pagamento em aberto");
    const out = view(overview({ status: "active", access: "full", plan: "monthly", nextPlan: "yearly", method: "pix" }));
    expect(out).toContain("Troca de plano");
    expect(out).toContain("Pix");
  });

  it("the history says paid, open and unavailable in their own words", () => {
    const out = view(overview(), [entry({ id: "1", status: "RECEIVED", paidOn: "2026-12-10" }), entry({ id: "2", status: "OVERDUE" }), entry({ id: "3", status: "WEIRD", method: "OTHER", invoiceUrl: null, receiptUrl: null })]);
    expect(out).toContain("Pago em 10/12/2026");
    expect(out).toContain("Ver recibo");
    expect(out).toContain("Vencido");
    expect(out).toContain("Pagar");
    expect(out).toContain("WEIRD");
    expect(view(overview(), [], true)).toContain("Histórico indisponível agora");
  });
});

describe("inactive plan card", () => {
  it("explains the read-only state and points to the payment screen", () => {
    const html = renderToStaticMarkup(createElement(PlanInactiveCard, {}));
    expect(text(html)).toContain("Você só consegue ver os seus dados");
    expect(html).toContain('href="/assinatura"');
  });

  it("collapsed, it is one link with an accessible name", () => {
    const html = renderToStaticMarkup(createElement(PlanInactiveCard, { collapsed: true }));
    expect(html).toContain('aria-label="Plano inativo. Ativar plano"');
  });
});
