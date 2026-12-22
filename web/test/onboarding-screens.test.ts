import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/primeiros-passos" }));
vi.mock("@/server/api/onboarding-actions", () => ({ saveGuideAccountsAction: vi.fn(), saveGuideCardsAction: vi.fn(), saveGuideCategoriesAction: vi.fn(), saveGuideTagsAction: vi.fn() }));
vi.mock("@/server/api/preferences-actions", () => ({ saveOnboardingAction: vi.fn() }));

const { OnboardingFlow } = await import("@/features/onboarding/OnboardingFlow");
const { AccountsStep, CardsStep, CategoriesStep, TagsStep, WelcomeStep } = await import("@/features/onboarding/steps");
const { DoneScreen } = await import("@/features/onboarding/DoneScreen");
const { createDraft, newAccount, newCard, takeOut } = await import("@/features/onboarding/draft");
const { STEP_TITLES, yelMoment } = await import("@/features/onboarding/script");

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const none = { accounts: [], cards: [], categories: [], tags: [] };
const onChange = () => undefined;

describe("welcome", () => {
  it("greets a new person and a returning one differently", () => {
    expect(text(renderToStaticMarkup(createElement(WelcomeStep, { resuming: false })))).toContain("você pode pular qualquer um");
    expect(text(renderToStaticMarkup(createElement(WelcomeStep, { resuming: true })))).toContain("Tudo o que você já fez está guardado");
  });
});

describe("accounts step", () => {
  it("shows the banks as toggle buttons and no account until one is picked", () => {
    const html = renderToStaticMarkup(createElement(AccountsStep, { draft: createDraft(none), onChange }));
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("aria-pressed=\"true\"");
    expect(html).not.toContain('aria-label="Suas contas"');
    expect(text(html)).toContain("Adicionar outra conta");
    expect(text(html)).toContain("Dinheiro na carteira");
  });

  it("a picked bank is pressed and its account can be edited or removed, with the refusal under it", () => {
    const draft = createDraft(none);
    const account = { ...newAccount("nubank"), name: "Nubank", error: "Já existe uma conta com esse nome." };
    const html = renderToStaticMarkup(createElement(AccountsStep, { draft: { ...draft, accounts: [account] }, onChange }));
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Suas contas"');
    expect(html).toContain('aria-label="Remover Nubank"');
    expect(text(html)).toContain("Já existe uma conta com esse nome.");
    expect(text(html)).toContain("Saldo hoje");
  });

  it("an account already saved shows its balance as text, not as a field to type again", () => {
    const account = { ...newAccount("itau"), name: "Itaú", id: "a1", funded: true, balance: 150_000 };
    const out = text(renderToStaticMarkup(createElement(AccountsStep, { draft: { ...createDraft(none), accounts: [account] }, onChange })));
    expect(out).toContain("Saldo hoje: R$ 1.500,00");
  });

  it("an account taken out of the list does not show", () => {
    const account = { ...newAccount("nubank"), id: "a1", name: "Velha" };
    const draft = { ...createDraft(none), accounts: takeOut([account], account.key) };
    expect(text(renderToStaticMarkup(createElement(AccountsStep, { draft, onChange })))).not.toContain("Velha");
  });

  it("a name that is too long is told to be shorter", () => {
    const account = { ...newAccount(null), name: "x".repeat(70) };
    expect(text(renderToStaticMarkup(createElement(AccountsStep, { draft: { ...createDraft(none), accounts: [account] }, onChange })))).toContain("Use até 60 letras.");
  });
});

describe("cards step", () => {
  it("offers the issuers and asks which account pays only when there is a saved account", () => {
    const empty = text(renderToStaticMarkup(createElement(CardsStep, { draft: { ...createDraft(none), cards: [{ ...newCard("nubank", null), name: "Roxinho" }] }, onChange })));
    expect(empty).toContain("Se não usa nenhum, é só pular este passo");
    expect(empty).toContain("Nome do cartão");
    expect(empty).toContain("Limite");
    expect(empty).not.toContain("Conta que paga a fatura");

    const saved = { ...newAccount("itau"), id: "a1", name: "Itaú" };
    const withAccount = text(renderToStaticMarkup(createElement(CardsStep, { draft: { ...createDraft(none), accounts: [saved], cards: [{ ...newCard("nubank", saved.key), name: "Roxinho" }] }, onChange })));
    expect(withAccount).toContain("Conta que paga a fatura");
  });
});

describe("categories step", () => {
  it("lists the suggested expenses by group, each one checked and editable, and not the income ones", () => {
    const draft = createDraft(none);
    const html = renderToStaticMarkup(createElement(CategoriesStep, { draft, onChange, kind: "expense" }));
    expect(text(html)).toContain("Criar outro gasto");
    expect(text(html)).toContain("Marcamos os gastos que a maioria das pessoas tem");
    expect(html).toContain("checked");
    const income = draft.categories.find((c) => c.kind === "income")!;
    expect(html).not.toContain(`aria-label="Editar ${income.name}"`);
    const own = draft.categories.find((c) => c.kind === "expense")!;
    expect(html).toContain(`aria-label="Editar ${own.name}"`);
  });

  it("the income step speaks of income", () => {
    expect(text(renderToStaticMarkup(createElement(CategoriesStep, { draft: createDraft(none), onChange, kind: "income" })))).toContain("Criar outra receita");
  });

  it("an unchecked category is not hidden, only dimmed, and its refusal is read out", () => {
    const draft = createDraft(none);
    const first = draft.categories.find((c) => c.kind === "expense")!;
    const html = renderToStaticMarkup(createElement(CategoriesStep, { draft: { ...draft, categories: draft.categories.map((c) => (c.key === first.key ? { ...c, on: false, error: "Nome já usado." } : c)) }, onChange, kind: "expense" }));
    expect(html).toContain("opacity-40");
    expect(text(html)).toContain("Nome já usado.");
    expect(text(html)).toContain(first.name);
  });
});

describe("tags step", () => {
  it("shows the suggested tags and keeps Adicionar off until a name is typed", () => {
    const html = renderToStaticMarkup(createElement(TagsStep, { draft: createDraft(none), onChange }));
    const add = html.split("<button").find((b) => text(b).endsWith("Adicionar"));
    expect(add).toContain('disabled=""');
    expect(text(html)).toContain("Nova tag");
  });
});

describe("done screen", () => {
  it("says what was set up, with the last one joined by e", () => {
    const out = text(renderToStaticMarkup(createElement(DoneScreen, { counts: { accounts: 2, cards: 1, categories: 5, tags: 0 } })));
    expect(out).toContain("Você deixou pronto: 2 contas, 1 cartão e 5 categorias.");
    expect(out).toContain("Lançar o primeiro gasto");
    expect(out).toContain("Criar um orçamento");
    expect(out).toContain("Começar uma reserva");
  });

  it("when nothing was set up it says that is fine", () => {
    const html = renderToStaticMarkup(createElement(DoneScreen, { counts: { accounts: 0, cards: 0, categories: 0, tags: 0 } }));
    expect(text(html)).toContain("Tudo bem, você pode fazer isso quando quiser.");
    expect(html).toContain('href="/orcamento"');
    expect(html).toContain('href="/reserva"');
  });
});

describe("the guide as a whole", () => {
  it("opens on the welcome screen, with a way out for later and no back button", () => {
    const html = renderToStaticMarkup(createElement(OnboardingFlow, { existing: none }));
    const out = text(html);
    expect(out).toContain(STEP_TITLES.welcome);
    expect(out).toContain("Vamos começar");
    expect(out).toContain("Fazer depois");
    expect(out).not.toContain("Voltar");
    expect(out).toContain(yelMoment("welcome", false).line);
  });

  it("a person with something saved is welcomed back", () => {
    const html = renderToStaticMarkup(createElement(OnboardingFlow, { existing: { ...none, tags: [{ id: "t1", name: "viagem", usage: 0 }] } }));
    expect(text(html)).toContain("Que bom ver você de novo");
  });
});
