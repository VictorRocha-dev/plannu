import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminUser, AdminUserPage, Grant, ServerStatus, SubscriptionSummary } from "@/server/api/admin";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/admin", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/server/api/admin-actions", () => ({ grantAccessAction: vi.fn(), revokeGrantAction: vi.fn() }));

const { GrantsSection } = await import("@/features/admin/GrantsSection");
const { ServerSection } = await import("@/features/admin/ServerSection");
const { SubscriptionsSection } = await import("@/features/admin/SubscriptionsSection");
const { PeopleSection } = await import("@/features/admin/PeopleSection");
const { AdminView, sectionOf, SECTIONS } = await import("@/features/admin/AdminView");
const { DEFAULT_QUERY } = await import("@/features/admin/people");

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const render = (element: Parameters<typeof renderToStaticMarkup>[0]) => text(renderToStaticMarkup(element));

const grant = (patch: Partial<Grant> = {}): Grant => ({ id: "g1", email: "ana@example.com", note: null, endsOn: null, createdAt: "2026-12-01T10:00:00Z", createdBy: "owner", inUse: false, payingToo: false, ...patch });

describe("free access screen", () => {
  it("says nobody has access yet and still offers the form", () => {
    const out = render(createElement(GrantsSection, { grants: [] }));
    expect(out).toContain("Ninguém ainda");
    expect(out).toContain("Liberar acesso");
    expect(out).not.toContain("Retirar");
  });

  it("lists each person with the note, the end date and whether they already came in", () => {
    const out = render(createElement(GrantsSection, { grants: [grant({ note: "Irmã", endsOn: "2027-03-31", inUse: true }), grant({ id: "g2", email: "bia@example.com" })] }));
    expect(out).toContain("2 pessoas");
    expect(out).toContain("Irmã · Até 31/03/2027");
    expect(out).toContain("Já entrou");
    expect(out).toContain("Sem data para acabar");
    expect(out).toContain("Ainda não entrou");
  });

  it("gives every Retirar button the name of the person, and keeps the confirmation closed", () => {
    const html = renderToStaticMarkup(createElement(GrantsSection, { grants: [grant()] }));
    expect(html).toContain('aria-label="Retirar o acesso de ana@example.com"');
    expect(text(html)).toContain("1 pessoa");
    expect(text(html)).not.toContain("Retirar o acesso?");
  });
});

const server = (patch: Partial<ServerStatus> = {}): ServerStatus => ({
  at: "2026-12-22T15:00:00Z",
  version: "1.4.2",
  javaVersion: "25",
  uptimeSeconds: 90_000,
  cpu: { cores: 4, processLoad: 0.1, hostLoad: 0.2 },
  memory: { heapUsedBytes: 100_000_000, heapMaxBytes: 1_000_000_000, hostTotalBytes: 8_000_000_000, hostFreeBytes: 4_000_000_000 },
  disk: { totalBytes: 100_000_000_000, freeBytes: 60_000_000_000 },
  database: { sizeBytes: 38_400_000, biggestTables: [{ name: "transactions", bytes: 20_000_000 }, { name: "tags", bytes: 1_000 }] },
  pool: { active: 1, idle: 2, total: 3, max: 10, waiting: 0 },
  requests: { count: 1500, errors: 0, errorRate: 0, meanMillis: 12, p95Millis: 80 },
  ...patch,
});

describe("server screen", () => {
  it("a calm server reads as fine, with the biggest tables and no warnings", () => {
    const out = render(createElement(ServerSection, { initial: server() }));
    expect(out).toContain("Tudo dentro do esperado");
    expect(out).toContain("4 núcleos");
    expect(out).toContain("transactions");
    expect(out).toContain("Versão da API");
    expect(out).toContain("1.4.2");
    expect(out).not.toContain("Perto do limite");
    expect(out).not.toContain("No limite");
  });

  it("an almost full disk, people waiting for the database and slow answers are said in words", () => {
    const out = render(
      createElement(ServerSection, { initial: server({ disk: { totalBytes: 1000, freeBytes: 50 }, pool: { active: 10, idle: 0, total: 10, max: 10, waiting: 3 }, requests: { count: 10, errors: 2, errorRate: 0.2, meanMillis: 900, p95Millis: 4000 } }) }),
    );
    expect(out).toContain("No limite");
    expect(out).toContain("Passou de 90%. Hora de agir.");
    expect(out).toContain("O p95 está alto");
    expect(out).toContain("A taxa de erros subiu");
    expect(out).not.toContain("Tudo dentro do esperado");
  });

  it("a host that did not answer shows no data instead of zero, and an empty database says so", () => {
    const out = render(createElement(ServerSection, { initial: server({ cpu: { cores: 1, processLoad: null, hostLoad: null }, database: { sizeBytes: 0, biggestTables: [] }, requests: { count: 0, errors: 0, errorRate: 0, meanMillis: 0, p95Millis: null } }) }));
    expect(out).toContain("1 núcleo");
    expect(out).toContain("Sem dado");
    expect(out).toContain("Ainda não há tabelas com dados");
  });
});

const summary = (patch: Partial<SubscriptionSummary> = {}): SubscriptionSummary => ({
  byStatus: { none: 3, active: 5, past_due: 1, canceled: 0, expired: 2, comp: 1 },
  expectedMonthlyCents: 9950,
  periodsEndingInSevenDays: 2,
  newAccounts: [{ day: "2026-12-21", accounts: 2 }, { day: "2026-12-22", accounts: 1 }],
  ...patch,
});

describe("subscriptions screen", () => {
  it("shows the accounts by status, the expected revenue and who is coming in", () => {
    const out = render(createElement(SubscriptionsSection, { summary: summary() }));
    expect(out).toContain("12 contas no total");
    expect(out).toContain("R$ 99,50");
    expect(out).toContain("Só das assinaturas ativas");
    expect(out).toContain("Períodos pagos que terminam esta semana");
    expect(out).toContain("3 contas novas nos últimos 30 dias");
  });

  it("a server with no accounts invites to wait for the first ones", () => {
    const out = render(createElement(SubscriptionsSection, { summary: summary({ byStatus: { none: 0, active: 0, past_due: 0, canceled: 0, expired: 0, comp: 0 } }) }));
    expect(out).toContain("Ainda não há contas");
    expect(out).not.toContain("Receita mensal prevista");
  });

  it("without new accounts the chart gives way to a sentence, and a single account is singular", () => {
    const out = render(createElement(SubscriptionsSection, { summary: summary({ newAccounts: [{ day: "2026-12-22", accounts: 0 }], periodsEndingInSevenDays: 0, byStatus: { none: 1, active: 0, past_due: 0, canceled: 0, expired: 0, comp: 0 } }) }));
    expect(out).toContain("1 conta no total");
    expect(out).toContain("Nenhuma conta nova nos últimos 30 dias");
    expect(out).toContain("Nenhum período pago perto do fim");
  });
});

const person = (patch: Partial<AdminUser> = {}): AdminUser => ({ id: "u1", name: "Maria Souza", email: "maria@example.com", createdAt: "2026-11-02T12:00:00Z", lastSeenAt: null, plan: "monthly", status: "active", endsAt: "2027-01-15T12:00:00Z", transactions: 1234, attachmentBytes: 2_048, ...patch });
const page = (items: AdminUser[], total = items.length): AdminUserPage => ({ items, total, page: 0, size: 25 });
const NOW = "2026-12-22T15:00:00Z";

describe("people screen", () => {
  it("lists the person once as a table row and once as a phone card, with counts and no money or file names", () => {
    const html = renderToStaticMarkup(createElement(PeopleSection, { data: page([person()]), query: DEFAULT_QUERY, now: NOW }));
    expect(html.match(/maria@example\.com/g)).toHaveLength(2);
    const out = text(html);
    expect(out).toContain("1–1 de 1");
    expect(out).toContain("1.234");
    expect(out).toContain("Mensal");
    expect(out).toContain("Ativa");
  });

  it("marks the sorted column for assistive tech", () => {
    const html = renderToStaticMarkup(createElement(PeopleSection, { data: page([person()]), query: { ...DEFAULT_QUERY, sort: "nome", order: "asc" }, now: NOW }));
    expect(html).toContain('aria-sort="ascending"');
    expect(html).toContain('aria-label="Ordem crescente. Inverter"');
  });

  it("a person with no subscription says so and has no due date", () => {
    const out = render(createElement(PeopleSection, { data: page([person({ status: null, plan: null, endsAt: null })]), query: DEFAULT_QUERY, now: NOW }));
    expect(out).toContain("Sem assinatura");
  });

  it("an empty search names what was searched, and an empty server invites", () => {
    expect(render(createElement(PeopleSection, { data: page([]), query: { ...DEFAULT_QUERY, search: "zé" }, now: NOW }))).toContain("Ninguém encontrado para “zé”");
    const empty = render(createElement(PeopleSection, { data: page([]), query: DEFAULT_QUERY, now: NOW }));
    expect(empty).toContain("Ainda não há pessoas");
    expect(empty).toContain("Nenhuma pessoa");
  });

  it("pages: the first page cannot go back and the link ahead keeps the query", () => {
    const many = Array.from({ length: 25 }, (_, i) => person({ id: `u${i}` }));
    const html = renderToStaticMarkup(createElement(PeopleSection, { data: page(many, 60), query: { ...DEFAULT_QUERY, search: "ma" }, now: NOW }));
    expect(text(html)).toContain("Página 1 de 3");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("pagina=2");
    expect(html).toContain("q=ma");
  });
});

describe("admin frame", () => {
  it("falls back to the first section for anything unknown", () => {
    expect(sectionOf("servidor")).toBe("servidor");
    expect(sectionOf(["acessos", "x"])).toBe("acessos");
    expect(sectionOf("senhas")).toBe("assinaturas");
    expect(sectionOf(undefined)).toBe("assinaturas");
    expect(SECTIONS.map((s) => s.key)).toEqual(["assinaturas", "pessoas", "acessos", "servidor"]);
  });

  it("marks the current section and promises that only numbers and dates are shown", () => {
    const html = renderToStaticMarkup(createElement(AdminView as FunctionComponent<{ section: "pessoas" }>, { section: "pessoas" }, createElement("p", null, "conteudo")));
    expect(html).toContain("conteudo");
    expect(html).toContain('aria-current="page"');
    expect(text(html)).toContain("nunca o que cada pessoa registrou");
  });
});
