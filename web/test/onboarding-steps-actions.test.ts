import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Records every element the steps create, so the handlers a person would trigger can be called with what the browser would give
// them. There is no DOM here: the steps are controlled, so what matters is the draft each handler hands to onChange.
const seen = vi.hoisted(() => ({ elements: [] as { type: unknown; props: Record<string, unknown> }[] }));
vi.mock("react/jsx-dev-runtime", async (original) => {
  const real = await original<typeof import("react/jsx-dev-runtime")>();
  return { ...real, jsxDEV: (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => (seen.elements.push({ type, props }), (real.jsxDEV as (...a: unknown[]) => unknown)(type, props, ...rest)) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));

const { AccountsStep, CardsStep, CategoriesStep, TagsStep } = await import("@/features/onboarding/steps");
const { createDraft, newAccount, newCard } = await import("@/features/onboarding/draft");

const none = { accounts: [], cards: [], categories: [], tags: [] };
type Props = Record<string, unknown>;

function render(component: unknown, props: Props) {
  seen.elements.length = 0;
  renderToStaticMarkup(createElement(component as FunctionComponent<Props>, props));
  const find = (match: (p: Props, type: unknown) => boolean) => {
    const found = seen.elements.find((e) => match(e.props, e.type));
    if (!found) throw new Error("element not rendered");
    return found.props;
  };
  const call = (match: (p: Props) => boolean, handler: string, ...args: unknown[]) => (find((p) => match(p)) [handler] as (...a: unknown[]) => void)(...args);
  return { find, call };
}

describe("accounts step handlers", () => {
  it("picking a bank adds an account of that bank, and picking it again takes it out", () => {
    const draft = createDraft(none);
    const onChange = vi.fn();
    const { call } = render(AccountsStep, { draft, onChange });
    call((p) => p["aria-pressed"] === false && p.className !== undefined, "onClick");
    const next = onChange.mock.calls[0][0];
    expect(next.accounts).toHaveLength(1);
    expect(next.accounts[0]).toMatchObject({ kind: "checking", id: null });
    expect(next.accounts[0].institution).toBeTruthy();

    const again = vi.fn();
    const second = render(AccountsStep, { draft: next, onChange: again });
    second.call((p) => p["aria-pressed"] === true, "onClick");
    expect(again.mock.calls[0][0].accounts).toEqual([]);
  });

  it("the wallet is a cash account", () => {
    const onChange = vi.fn();
    const { find } = render(AccountsStep, { draft: createDraft(none), onChange });
    const buttons = [] as Props[];
    seen.elements.forEach((e) => e.type === "button" && e.props["aria-pressed"] !== undefined && buttons.push(e.props));
    (buttons.at(-1)!.onClick as () => void)();
    expect(onChange.mock.calls[0][0].accounts[0]).toMatchObject({ kind: "cash", institution: "carteira" });
    expect(find((p) => p.variant === "soft")).toBeTruthy();
  });

  it("adds an empty account, renames it by hand and removes it", () => {
    const onChange = vi.fn();
    const draft = { ...createDraft(none), accounts: [{ ...newAccount("nubank"), name: "Nubank" }] };
    const { call } = render(AccountsStep, { draft, onChange });
    call((p) => p.variant === "soft", "onClick");
    expect(onChange.mock.calls[0][0].accounts).toHaveLength(2);
    call((p) => p.label === "Nome da conta", "onChange", { target: { value: "Conta do trabalho" } });
    expect(onChange.mock.calls[1][0].accounts[0]).toMatchObject({ name: "Conta do trabalho", named: true, error: null });
    call((p) => p.label === "Saldo hoje", "onChange", 250_000);
    expect(onChange.mock.calls[2][0].accounts[0].balance).toBe(250_000);
    call((p) => p.label === "Remover Nubank", "onClick");
    expect(onChange.mock.calls[3][0].accounts).toEqual([]);
  });

  it("removing an account already saved only marks it, so the save can delete it", () => {
    const onChange = vi.fn();
    const draft = { ...createDraft(none), accounts: [{ ...newAccount("itau"), id: "a1", name: "Itaú" }] };
    render(AccountsStep, { draft, onChange }).call((p) => p.label === "Remover Itaú", "onClick");
    expect(onChange.mock.calls[0][0].accounts[0]).toMatchObject({ id: "a1", removed: true });
  });
});

describe("cards step handlers", () => {
  it("a card is filled field by field and pays from the first saved account", () => {
    const onChange = vi.fn();
    const saved = { ...newAccount("itau"), id: "a1", name: "Itaú" };
    const draft = { ...createDraft(none), accounts: [saved], cards: [{ ...newCard("nubank", saved.key), name: "Roxinho" }] };
    const { call } = render(CardsStep, { draft, onChange });
    call((p) => p.label === "Limite", "onChange", 500_000);
    expect(onChange.mock.calls[0][0].cards[0].limit).toBe(500_000);
    call((p) => p.label === "Fecha dia", "onChange", "5");
    expect(onChange.mock.calls[1][0].cards[0].closing).toBe("5");
    call((p) => p.label === "Vence dia", "onChange", "12");
    expect(onChange.mock.calls[2][0].cards[0].due).toBe("12");
    call((p) => p.label === "Conta que paga a fatura", "onChange", saved.key);
    expect(onChange.mock.calls[3][0].cards[0].accountKey).toBe(saved.key);
    call((p) => p.label === "Nome do cartão", "onChange", { target: { value: "Cartão da casa" } });
    expect(onChange.mock.calls[4][0].cards[0]).toMatchObject({ name: "Cartão da casa", named: true });
    call((p) => p.label === "Remover Roxinho", "onClick");
    expect(onChange.mock.calls[5][0].cards).toEqual([]);
  });

  it("picking an issuer adds a card paid by the first saved account", () => {
    const onChange = vi.fn();
    const saved = { ...newAccount("itau"), id: "a1", name: "Itaú" };
    const { call } = render(CardsStep, { draft: { ...createDraft(none), accounts: [saved] }, onChange });
    call((p) => p["aria-pressed"] === false, "onClick");
    expect(onChange.mock.calls[0][0].cards[0].accountKey).toBe(saved.key);
    call((p) => p.variant === "soft", "onClick");
    expect(onChange.mock.calls[1][0].cards[0]).toMatchObject({ institution: null, accountKey: saved.key });
  });
});

describe("categories and tags handlers", () => {
  it("unchecking a suggested category keeps it in the list, off", () => {
    const onChange = vi.fn();
    const draft = createDraft(none);
    const first = draft.categories.find((c) => c.kind === "expense")!;
    render(CategoriesStep, { draft, onChange, kind: "expense" }).call((p) => p["aria-label"] === `Usar ${first.name}`, "onChange", { target: { checked: false } });
    const changed = onChange.mock.calls[0][0].categories.find((c: { key: string }) => c.key === first.key);
    expect(changed.on).toBe(false);
    expect(onChange.mock.calls[0][0].categories).toHaveLength(draft.categories.length);
  });

  it("a tag chip turns the tag on and off", () => {
    const onChange = vi.fn();
    const draft = createDraft(none);
    const { call } = render(TagsStep, { draft, onChange });
    call((p) => p.active === false, "onClick");
    expect(onChange.mock.calls[0][0].tags.filter((t: { on: boolean }) => t.on)).toHaveLength(1);
  });

  it("Enter in the new tag field never submits the step, and with no name it makes no tag", () => {
    const onChange = vi.fn();
    const draft = createDraft(none);
    const { find } = render(TagsStep, { draft, onChange });
    const field = find((p) => p.label === "Nova tag");
    const stop = { preventDefault: vi.fn(), stopPropagation: vi.fn(), key: "Enter" };
    // Nothing typed yet: Enter is swallowed and no tag is made.
    (field.onKeyDown as (e: unknown) => void)(stop);
    expect(stop.preventDefault).toHaveBeenCalled();
    expect(stop.stopPropagation).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    (field.onKeyDown as (e: unknown) => void)({ ...stop, key: "a" });
    // Any other key is left alone.
    expect(stop.preventDefault).toHaveBeenCalledTimes(1);
  });
});
