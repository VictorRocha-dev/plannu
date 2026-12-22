import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/server/account-actions", () => ({ deleteAccountAction: vi.fn(), renameAccountAction: vi.fn() }));
vi.mock("@/server/auth-actions", () => ({ signOutAction: vi.fn(), createAccountFromDemoAction: vi.fn() }));

const { AccountView } = await import("@/features/account/AccountView");
const { DeleteAccountForm } = await import("@/features/account/AccountForms");
const { DemoBar } = await import("@/features/demo/DemoBar");
const { SuccessView } = await import("@/features/billing/SuccessView");
const { NoPlanYet } = await import("@/features/billing/NoPlanYet");
const { PlanInactiveGate } = await import("@/features/billing/PlanInactiveGate");

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const profile = { name: "Maria Souza", email: "maria@example.com", image: null, local: false };
const view = (props: Partial<Parameters<typeof AccountView>[0]> = {}) => renderToStaticMarkup(createElement(AccountView, { profile, billing: true, deletionDate: "2026-12-29T15:00:00Z", ...props }));

describe("my account", () => {
  it("shows who is signed in, how they sign in and where to see the subscription", () => {
    const html = view();
    const out = text(html);
    expect(out).toContain("Maria Souza");
    expect(out).toContain("maria@example.com");
    expect(out).toContain("Não há senha para guardar");
    expect(out).toContain("Sair");
    expect(html).toContain('href="/assinatura"');
    expect(html).toContain('href="/api/conta/exportar"');
  });

  it("uses the e-mail and its first letter when there is no name, and a photo when there is one", () => {
    expect(text(view({ profile: { ...profile, name: null } }))).toContain("M maria@example.com");
    const withPhoto = view({ profile: { ...profile, image: "https://photos.example/a.png" } });
    expect(withPhoto).toContain('src="https://photos.example/a.png"');
    expect(withPhoto).toContain('alt=""');
  });

  it("without sign-in on this environment there is nothing to sign out of", () => {
    const out = text(view({ profile: { ...profile, local: true } }));
    expect(out).toContain("Login desativado neste ambiente");
    expect(out).not.toContain("Sair");
  });

  it("hides the subscription card on a server that does not charge, and says free access once", () => {
    expect(view({ billing: false })).not.toContain('href="/assinatura"');
    expect(text(view({ billing: false, freeAccess: { until: "2027-03-31" } }))).toContain("Você usa tudo sem pagar, até 31/03/2027.");
    expect(text(view({ freeAccess: { until: null } }))).toContain("Você usa tudo sem pagar.");
  });

  it("offers the deletion with its 7 day promise, or refuses it for the owner's account", () => {
    const out = text(view());
    expect(out).toContain("A exclusão só acontece depois de 7 dias");
    expect(out).toContain("Excluir minha conta");
    const owner = text(view({ protectedAccount: true }));
    expect(owner).toContain("não pode ser excluída");
    expect(owner).not.toContain("A exclusão só acontece");
  });

  it("the deletion form starts closed: it only explains until the person asks", () => {
    const html = renderToStaticMarkup(createElement(DeleteAccountForm, { date: "29/12/2026" }));
    expect(html).not.toContain('name="confirm"');
    expect(text(html)).toContain("você pode voltar atrás quando quiser");
  });
});

describe("demo bar", () => {
  it("reminds that nothing is saved and offers to create an account", () => {
    const out = text(renderToStaticMarkup(createElement(DemoBar, { sourceHref: null })));
    expect(out).toContain("Você está na demonstração. Nada é salvo.");
    expect(out).toContain("Criar conta");
  });

  it("shows the code link only when the repository is public, opening in another tab", () => {
    expect(renderToStaticMarkup(createElement(DemoBar, { sourceHref: null }))).not.toContain("GitHub");
    const html = renderToStaticMarkup(createElement(DemoBar, { sourceHref: "https://code.example/plannu" }));
    expect(html).toContain('href="https://code.example/plannu"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(text(html)).toContain("(abre em outra aba)");
  });
});

describe("payment success screen", () => {
  const screen = (status: string) => text(renderToStaticMarkup(createElement(SuccessView, { overview: { status, access: "full", canCancel: true, pending: null, method: "pix", plan: "monthly", card: null, periodEndsOn: "2027-01-22", nextCharge: { date: "2027-01-22", cents: 1990 } } as never })));

  it("celebrates only when the subscription is really active", () => {
    const out = screen("active");
    expect(out).toContain("Pagamento confirmado. Obrigado!");
    expect(out).not.toContain("Ver assinatura");
    // What was bought, and when the next charge comes.
    expect(out).toContain("Mensal · R$ 19,90/mês");
    expect(out).toContain("Próxima cobrança 22/01/2027");
  });

  it.each(["none", "past_due", "canceled", "expired"])("says it is confirming while the status is %s, and links to the subscription", (status) => {
    const out = screen(status);
    expect(out).toContain("Estamos confirmando o seu pagamento");
    expect(out).not.toContain("Obrigado");
    expect(out).toContain("Ver assinatura");
    expect(out).toContain("Ir para o app");
    expect(out).not.toContain("Próxima cobrança");
  });
});

describe("plan inactive", () => {
  it("a screen with nothing created yet invites instead of showing the first step", () => {
    const out = text(renderToStaticMarkup(createElement(NoPlanYet, { what: "um orçamento", action: "Ativar o plano" })));
    expect(out).toContain("Você ainda não criou um orçamento");
    expect(out).toContain("Com o plano inativo dá para ver tudo, mas não criar nada novo.");
    expect(out).toContain("Ativar o plano");
  });

  it("the gate renders what is inside, and the invitation dialog only exists for a read-only plan", () => {
    const inside = createElement("p", null, "conteúdo");
    expect(text(renderToStaticMarkup(createElement(PlanInactiveGate as FunctionComponent<{ readOnly: boolean }>, { readOnly: false }, inside)))).toBe("conteúdo");
    const readOnly = renderToStaticMarkup(createElement(PlanInactiveGate as FunctionComponent<{ readOnly: boolean }>, { readOnly: true }, inside));
    expect(readOnly).toContain("conteúdo");
    expect(readOnly).not.toContain("Seu plano está inativo");
  });
});
