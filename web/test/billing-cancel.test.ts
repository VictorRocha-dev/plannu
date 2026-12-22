import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CANCEL_REASONS, isCancelReason, lastFullDay } from "@/features/billing/cancel";
import { statusSummary } from "@/features/billing/labels";
import type { BillingOverview } from "@/server/api/billing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/server/api/billing-actions", () => ({ cancelSubscriptionAction: vi.fn() }));

const { CancelView, WhatHappens } = await import("@/features/billing/CancelView");
const { CancelDone } = await import("@/features/billing/CancelDone");
const { SuccessView } = await import("@/features/billing/SuccessView");
const { CancellationsPanel } = await import("@/features/admin/CancellationsPanel");
const { RefusedScreen } = await import("@/features/billing/pay/RefusedScreen");
const { CardBrandMark } = await import("@/features/billing/pay/CardBrandMark");

const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
const text = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("cancellation", () => {
  it("promises full use only until a day that is still paid", () => {
    expect(lastFullDay({ periodEndsOn: "2027-01-22" }, "2026-12-22")).toBe("2027-01-22");
    expect(lastFullDay({ periodEndsOn: "2026-12-22" }, "2026-12-22")).toBe("2026-12-22");
    expect(lastFullDay({ periodEndsOn: "2026-12-20" }, "2026-12-22")).toBeNull();
    expect(lastFullDay({ periodEndsOn: null }, "2026-12-22")).toBeNull();
  });

  it("starts by asking why, with every reason, an optional comment and a way to stay", () => {
    const out = html(createElement(CancelView, { until: "2027-01-22" }));
    for (const reason of CANCEL_REASONS) expect(text(out)).toContain(reason.label);
    expect(text(out)).toContain("Opcional");
    expect(text(out)).toContain("Manter assinatura");
    // Nothing is chosen for the person, and nothing cancels from the first step.
    expect(out).not.toContain("checked=");
    expect(text(out)).not.toContain("Cancelar assinatura");
  });

  it("says before canceling what stops today, what works until the paid day and that nothing is deleted", () => {
    const paid = text(html(createElement(WhatHappens, { until: "2027-01-22" })));
    expect(paid).toContain("Até 22/01/2027 Você continua usando tudo");
    expect(paid).toContain("Depois de 22/01/2027 Seus dados ficam guardados");
    expect(paid).toContain("a próxima cobrança só vem nesse dia");
    expect(paid).not.toContain("em aberto");
    // With no paid days left there is no date to promise, and an open charge stops being valid.
    const unpaid = text(html(createElement(WhatHappens, { until: null })));
    expect(unpaid).toContain("A partir de agora Seus dados ficam guardados");
    expect(unpaid).toContain("Um Pix ou boleto em aberto deixa de valer");
    expect(unpaid).not.toMatch(/\d{2}\/\d{2}/);
  });

  it("knows its own reasons only", () => {
    expect(isCancelReason("did_not_like")).toBe(true);
    expect(isCancelReason("DROP TABLE")).toBe(false);
    expect(isCancelReason(null)).toBe(false);
  });

  it("the goodbye says until when it works, that the data stays, and how deleting is different", () => {
    const out = html(createElement(CancelDone, { until: "2027-01-22" }));
    expect(text(out)).toContain("até 22/01/2027");
    expect(text(out)).toContain("seus dados continuam guardados");
    expect(out).toContain('href="/conta#excluir"');
    expect(text(out)).toContain("7 dias depois do pedido");
    expect(text(html(createElement(CancelDone, { until: null })))).not.toContain("até null");
  });
});

describe("answers in the admin panel", () => {
  it("counts the reasons and shows the comments", () => {
    const out = text(html(createElement(CancellationsPanel, { notes: [
      { day: "2026-12-22", plan: "monthly", reason: "not_using", comment: "Volto no ano que vem" },
      { day: "2026-12-21", plan: null, reason: "not_using", comment: null },
      { day: "2026-12-20", plan: "yearly", reason: null, comment: "Só isso" },
    ] })));
    expect(out).toContain("Usei pouco 2");
    expect(out).toContain("Mensal · 22/12/2026");
    expect(out).toContain("Volto no ano que vem");
    expect(out).toContain("Sem motivo marcado");
  });

  it("tells nobody answered from could not load", () => {
    expect(text(html(createElement(CancellationsPanel, { notes: [] })))).toContain("Nenhuma resposta ainda");
    expect(text(html(createElement(CancellationsPanel, { notes: null })))).toContain("Respostas indisponíveis agora");
  });
});

describe("a payment that did not go through", () => {
  const screen = (method: "pix" | "credit_card" | "boleto") => text(html(createElement(RefusedScreen, { method, reason: "O cartão não tem limite disponível.", onBack: () => undefined, onSwitch: () => undefined })));

  it("says why, and offers another way to pay", () => {
    expect(screen("credit_card")).toContain("O cartão não tem limite disponível.");
    expect(screen("credit_card")).toContain("Pagar com Pix");
    expect(screen("credit_card")).toContain("os dados do cartão foram apagados");
    expect(screen("pix")).toContain("Pagar com cartão");
    expect(screen("boleto")).not.toContain("cartão foram apagados");
  });
});

describe("brand of the card", () => {
  it("has a picture with its name for every brand the form knows, and none for a number not recognised yet", () => {
    for (const [brand, name] of [["visa", "Visa"], ["mastercard", "Mastercard"], ["elo", "Elo"], ["amex", "American Express"], ["hipercard", "Hipercard"], ["diners", "Diners"]] as const) {
      expect(html(createElement(CardBrandMark, { brand })), brand).toContain(`aria-label="${name}"`);
    }
    expect(html(createElement(CardBrandMark, { brand: "unknown" }))).toBe("");
  });
});

describe("what an account is told after paying or canceling", () => {
  const account = (more: Partial<BillingOverview>) => ({ status: "active", access: "full", canCancel: true, pending: null, plan: "monthly", method: "pix", card: null, periodEndsOn: "2027-01-22", nextCharge: null, ...more }) as BillingOverview;
  const success = (more: Partial<BillingOverview>) => text(html(createElement(SuccessView, { overview: account(more) })));

  it("the receipt shows how it was paid, and names a brand it has no picture for", () => {
    expect(success({ method: "credit_card", card: { brand: "MASTERCARD", last4: "4444" } as never })).toContain("Mastercard final 4444");
    expect(success({ method: "credit_card", card: { brand: "JCB", last4: "0505" } as never })).toContain("final 0505");
    expect(success({ method: "boleto" })).toContain("Forma de pagamento Boleto");
    // Without a next charge the date is the end of the period, and what is not known is left out.
    expect(success({})).toContain("Próxima cobrança 22/01/2027");
    expect(success({ plan: null, method: null, periodEndsOn: null })).not.toMatch(/Plano |Forma de pagamento|Próxima cobrança/);
  });

  it("a cancellation, a renewal already arranged and an account without paid days read differently", () => {
    expect(statusSummary(account({ status: "canceled", canCancel: false })).detail).toContain("até 22/01/2027");
    expect(statusSummary(account({ status: "canceled", canCancel: false, periodEndsOn: null })).detail).toContain("até o fim do período");
    expect(statusSummary(account({ status: "canceled", access: "read_only", canCancel: false })).badge).toBe("Somente leitura");
    expect(statusSummary(account({ status: "canceled", method: "credit_card" }))).toMatchObject({ badge: "Renovação marcada", title: "Você voltou" });
    expect(statusSummary(account({ status: "past_due", access: "read_only" })).tone).toBe("danger");
    expect(statusSummary(account({ periodEndsOn: null })).title).toBe("Ativa");
  });
});
