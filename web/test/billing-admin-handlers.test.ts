import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingOverview } from "@/server/api/billing";

// Records the elements the screens create, so the handlers a person would trigger can be called. There is no DOM: state set
// after a render is not drawn, so these tests check what reaches the server actions (or does not) and what is prevented.
const seen = vi.hoisted(() => ({ elements: [] as { type: unknown; props: Record<string, unknown> }[] }));
vi.mock("react/jsx-dev-runtime", async (original) => {
  const real = await original<typeof import("react/jsx-dev-runtime")>();
  return { ...real, jsxDEV: (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => (seen.elements.push({ type, props }), (real.jsxDEV as (...a: unknown[]) => unknown)(type, props, ...rest)) };
});
const actions = vi.hoisted(() => ({
  subscribeAction: vi.fn(),
  changeMethodAction: vi.fn(),
  refreshBillingAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  grantAccessAction: vi.fn(),
  revokeGrantAction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: actions.push, refresh: actions.refresh }), usePathname: () => "/assinatura" }));
vi.mock("@/server/api/billing-actions", () => ({ subscribeAction: actions.subscribeAction, changeMethodAction: actions.changeMethodAction, refreshBillingAction: actions.refreshBillingAction, changePlanAction: actions.changePlanAction, cancelSubscriptionAction: actions.cancelSubscriptionAction }));
vi.mock("@/server/api/admin-actions", () => ({ grantAccessAction: actions.grantAccessAction, revokeGrantAction: actions.revokeGrantAction }));

const { PaymentPanel } = await import("@/features/billing/pay/PaymentPanel");
const { CardForm } = await import("@/features/billing/pay/CardForm");
const { ChoiceCards } = await import("@/features/billing/pay/ChoiceCards");
const { GrantsSection } = await import("@/features/admin/GrantsSection");

type Props = Record<string, unknown>;
const render = (component: unknown, props: Props) => {
  seen.elements.length = 0;
  const html = renderToStaticMarkup(createElement(component as FunctionComponent<Props>, props));
  const find = (match: (p: Props, type: unknown) => boolean) => {
    const found = seen.elements.find((e) => match(e.props, e.type));
    if (!found) throw new Error("element not rendered");
    return found.props;
  };
  return { html, find, call: (match: (p: Props, type: unknown) => boolean, handler: string, ...args: unknown[]) => (find(match)[handler] as (...a: unknown[]) => unknown)(...args) };
};

const overview = (patch: Partial<BillingOverview> = {}): BillingOverview => ({ status: "none" as never, access: "read_only", courtesy: null, courtesyEndsOn: null, plan: null, method: null, card: null, periodEndsOn: null, nextCharge: null, nextPlan: null, hasCustomer: false, canCancel: false, awaitingPayment: false, plans: [], pending: null, ...patch });
const submitEvent = () => ({ preventDefault: vi.fn() });

beforeEach(() => vi.clearAllMocks());

describe("payment form submit", () => {
  it("never reaches the server without a valid CPF, and does not reload the page", () => {
    const { call } = render(PaymentPanel, { overview: overview(), holderName: "Maria Souza" });
    const event = submitEvent();
    call((_, type) => type === "form", "onSubmit", event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(actions.subscribeAction).not.toHaveBeenCalled();
    expect(actions.changeMethodAction).not.toHaveBeenCalled();
  });

  it("never reaches the server without the payer's name", () => {
    const { call } = render(PaymentPanel, { overview: overview(), holderName: "   " });
    call((_, type) => type === "form", "onSubmit", submitEvent());
    expect(actions.subscribeAction).not.toHaveBeenCalled();
  });

  it("picking the plan and the way to pay is wired to the cards", () => {
    const { find } = render(PaymentPanel, { overview: overview(), holderName: "Maria" });
    const plan = find((p, type) => type === ChoiceCards && p.label === "Plano");
    const method = find((p, type) => type === ChoiceCards && p.label === "Forma de pagamento");
    expect((plan.choices as { value: string }[]).map((c) => c.value)).toEqual(["monthly", "yearly"]);
    expect((method.choices as { value: string; detail: string }[]).map((c) => `${c.value}:${c.detail}`)).toEqual(["pix:Na hora", "credit_card:Na hora", "boleto:Até 3 dias úteis"]);
  });
});

describe("choice cards", () => {
  it("tells which one was picked", () => {
    const onChange = vi.fn();
    render(ChoiceCards, { label: "Forma", value: "pix", onChange, columns: 3, choices: [{ value: "pix", title: "Pix" }, { value: "boleto", title: "Boleto" }] });
    seen.elements.filter((e) => e.type === "input").forEach((e) => (e.props.onChange as () => void)());
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(["pix", "boleto"]);
  });
});

describe("card form", () => {
  const empty = { holder: "", number: "", expiry: "", cvv: "" };

  it("shapes what is typed: number in groups, holder in capitals, expiry with a bar, security code in digits", () => {
    const onChange = vi.fn();
    const { call } = render(CardForm, { value: empty, onChange });
    call((p) => p.name === "cc-number", "onChange", { target: { value: "4111111111111111" } });
    call((p) => p.name === "cc-name", "onChange", { target: { value: "maria souza" } });
    call((p) => p.name === "cc-exp", "onChange", { target: { value: "1228" } });
    call((p) => p.name === "cc-csc", "onChange", { target: { value: "12a3" } });
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([
      { ...empty, number: "4111 1111 1111 1111" },
      { ...empty, holder: "MARIA SOUZA" },
      { ...empty, expiry: "12/28" },
      { ...empty, cvv: "123" },
    ]);
  });

  it("cuts the holder at 40 letters", () => {
    const onChange = vi.fn();
    render(CardForm, { value: empty, onChange }).call((p) => p.name === "cc-name", "onChange", { target: { value: "a".repeat(60) } });
    expect(onChange.mock.calls[0][0].holder).toHaveLength(40);
  });

  it("the card asks for the browser's own autocomplete tokens", () => {
    const { find } = render(CardForm, { value: empty, onChange: vi.fn() });
    expect(["cc-number", "cc-name", "cc-exp", "cc-csc"].map((n) => find((p) => p.name === n).autoComplete)).toEqual(["cc-number", "cc-name", "cc-exp", "cc-csc"]);
  });
});

describe("free access form", () => {
  it("withdrawing needs the confirmation: the button alone calls nothing", () => {
    const grant = { id: "g1", email: "ana@example.com", note: null, endsOn: null, createdAt: "2026-12-01T10:00:00Z", createdBy: "o", inUse: false, payingToo: false };
    const { call, find } = render(GrantsSection, { grants: [grant] });
    call((p) => p["aria-label"] === "Retirar o acesso de ana@example.com", "onClick");
    expect(actions.revokeGrantAction).not.toHaveBeenCalled();
    expect(find((p) => p.name === "note").maxLength).toBe(120);
  });
});
