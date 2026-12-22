import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCustomMark } from "@/config/institutions";
import { legalEntity } from "@/config/legal";
import { mcpUrl } from "@/config/public-links";
import { deletionInstantFrom } from "@/domain/account";
import { hasPreview } from "@/domain/attachments";
import { shortDate } from "@/domain/dates";
import { canHavePlace } from "@/components/finance/transaction-form/budget-place";
import { visibleRange } from "@/features/agenda/calendar";
import { clock } from "@/features/admin/format";
import { bankOf, createDraft as createInvestmentDraft, createSetup as createInvestmentSetup, targetName, totalOf } from "@/features/investments/onboarding/draft";
import { entryTitle } from "@/features/investments/entry";
import { quantityDecimals } from "@/features/investments/classes";
import { activeFilters, parseReportQuery } from "@/features/reports/query";
import { categoryPaint, signedAmount } from "@/features/reports/series";
import { showsPlan } from "@/server/api/billing";
import { plural } from "@/lib/format";
import type { Transaction } from "@/domain/types";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("account deletion date", () => {
  it("is exactly 7 days after the request, as an instant", () => {
    expect(deletionInstantFrom(new Date("2026-12-22T15:00:00Z"))).toBe("2026-12-29T15:00:00.000Z");
  });
});

describe("small rules", () => {
  it("only an expense that is not a reserve move can have a place in the budget", () => {
    expect(canHavePlace({ type: "expense", reserve_kind: null } as Transaction)).toBe(true);
    expect(canHavePlace({ type: "expense", reserve_kind: "deposit" } as Transaction)).toBe(false);
    expect(canHavePlace({ type: "income", reserve_kind: null } as Transaction)).toBe(false);
  });

  it("only images a browser draws get a preview, HEIC does not", () => {
    expect(["image/png", "image/jpeg", "image/webp"].every(hasPreview)).toBe(true);
    expect(["image/heic", "application/pdf", ""].some(hasPreview)).toBe(false);
  });

  it("knows the marks the app draws itself", () => {
    expect(isCustomMark("carteira")).toBe(true);
    expect(isCustomMark("nubank")).toBe(false);
    expect(isCustomMark(null)).toBe(false);
  });

  it("writes plurals by the count", () => {
    expect(plural(1, "conta", "contas")).toBe("1 conta");
    expect(plural(0, "conta", "contas")).toBe("0 contas");
  });

  it("only a server that charges and a person who is not on free access sees the plan", () => {
    expect(showsPlan(null)).toBe(false);
    expect(showsPlan({ courtesy: null } as never)).toBe(true);
    expect(showsPlan({ courtesy: "grant" } as never)).toBe(false);
  });

  it("coins take fractions of a unit, shares do not", () => {
    expect(quantityDecimals("crypto")).toBe(8);
    expect(quantityDecimals("stock")).toBe(0);
  });

  it("writes dates short and times in Brasília", () => {
    expect(shortDate("2026-12-21")).toBe("21/12/26");
    expect(clock(new Date("2026-12-21T21:05:00Z"))).toBe("18:05");
  });
});

describe("configuration from the environment", () => {
  it("the MCP address is null until it is set, and trimmed", () => {
    vi.stubEnv("NEXT_PUBLIC_MCP_URL", "");
    expect(mcpUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_MCP_URL", "  https://mcp.example/plannu ");
    expect(mcpUrl()).toBe("https://mcp.example/plannu");
  });

  it("the legal entity shows a visible placeholder, never an empty line, until the company data is set", () => {
    vi.stubEnv("COMPANY_CNPJ", "");
    expect(legalEntity().cnpj).toBe("{{CNPJ}}");
    vi.stubEnv("COMPANY_CNPJ", " 00.000.000/0001-00 ");
    expect(legalEntity().cnpj).toBe("00.000.000/0001-00");
  });
});

describe("calendar range", () => {
  it("covers whole weeks around the month, Sunday to Saturday", () => {
    const { from, to } = visibleRange("2026-12");
    expect(from <= "2026-12-01").toBe(true);
    expect(to >= "2026-12-31").toBe(true);
    expect(new Date(`${from}T12:00:00Z`).getUTCDay()).toBe(0);
    expect(new Date(`${to}T12:00:00Z`).getUTCDay()).toBe(6);
  });
});

describe("reports", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-22T15:00:00Z"), toFake: ["Date"] }));

  it("opens on the current month when the address names none", () => {
    expect(parseReportQuery({}).month).toBe("2026-12");
    expect(parseReportQuery({ mes: "2026-13" }).month).toBe("2026-12");
    expect(parseReportQuery({ mes: "2026-05" }).month).toBe("2026-05");
  });

  it("counts the filters in use", () => {
    const base = parseReportQuery({});
    expect(activeFilters(base)).toBe(0);
    expect(activeFilters({ ...base, categories: ["1", "2"], origins: ["card"] as never })).toBe(2);
  });

  it("signs the amounts and paints a group with its own color", () => {
    expect(signedAmount(1200)).toBe("+12,00");
    expect(signedAmount(-1200)).toBe("-12,00");
    expect(signedAmount(0)).toBe("0,00");
    expect(categoryPaint({ color: "ec5f1f" } as never)).toBe("#ec5f1f");
  });
});

describe("investments first visit", () => {
  const accounts = [
    { id: "a1", name: "Conta Nu", institution: "nubank", color: null, balance_cents: 0 },
    { id: "a2", name: "Reserva", institution: "itau", color: null, balance_cents: 0 },
  ] as never[];

  it("names the target account by the new name or by the one picked", () => {
    const setup = createInvestmentSetup(accounts, ["a2"], "2026-12-22");
    expect(setup.others.map((a) => a.id)).toEqual(["a1"]);
    expect(setup.reserveHidden).toBe(true);
    const fresh = createInvestmentDraft(setup);
    expect(targetName({ ...fresh, account: { ...fresh.account, name: "  Minha corretora " } }, setup)).toBe("Minha corretora");
    expect(targetName({ ...fresh, place: "existing", existingId: "a1" }, setup)).toBe("Conta Nu");
    expect(targetName({ ...fresh, place: "existing", existingId: "zzz" }, setup)).toBe("");
  });

  it("says the bank of the account the money goes to, when it is known", () => {
    const setup = createInvestmentSetup(accounts, [], "2026-12-22");
    const fresh = createInvestmentDraft(setup);
    expect(bankOf({ ...fresh, place: "existing", existingId: "a1" }, setup)).toBeTruthy();
    expect(bankOf(fresh, setup)).toBeNull();
  });

  it("an empty list of entries is worth nothing, and a quoted entry is titled by its code", () => {
    expect(totalOf([])).toBe(0);
    expect(entryTitle({ class: "stock", asset: { symbol: "PETR4" }, name: " Petro " } as never)).toBe("PETR4");
    expect(entryTitle({ class: "fixed", asset: null, name: "  CDB do banco " } as never)).toBe("CDB do banco");
  });
});
