import { describe, expect, it } from "vitest";
import { formatCpf, isValidCpf } from "@/features/billing/cpf";
import { bannerOf, statusSummary } from "@/features/billing/labels";
import { PLANS, planOfCharge } from "@/features/billing/pricing";
import type { BillingOverview } from "@/server/api/billing";

describe("pricing", () => {
  it("has the owner's price in cents: R$ 19,90 a month", () => {
    expect(PLANS.monthly).toMatchObject({ chargeCents: 1990, monthlyCents: 1990, months: 1 });
  });

  it("keeps the old yearly plan only so earlier subscriptions still resolve", () => {
    expect(PLANS.yearly).toMatchObject({ chargeCents: 19900, months: 12 });
  });

  it("finds the plan of a charge by its amount", () => {
    expect(planOfCharge(1990)).toBe("monthly");
    expect(planOfCharge(19900)).toBe("yearly");
    expect(planOfCharge(2600)).toBeNull();
  });
});

describe("CPF", () => {
  it("accepts valid numbers, formatted or not", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
    expect(isValidCpf("111.444.777-35")).toBe(true);
  });

  it("rejects wrong check digits, repeated digits and wrong lengths", () => {
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("000.000.000-00")).toBe(false);
    expect(isValidCpf("5299822472")).toBe(false);
    expect(isValidCpf("")).toBe(false);
  });

  it("formats while typing", () => {
    expect(formatCpf("529")).toBe("529");
    expect(formatCpf("5299")).toBe("529.9");
    expect(formatCpf("5299822")).toBe("529.982.2");
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(formatCpf("529.982.247-2599")).toBe("529.982.247-25");
  });
});

describe("texts", () => {
  const base: BillingOverview = {
    status: "active", access: "full", courtesy: null, courtesyEndsOn: null, plan: "monthly", method: "pix", card: null, periodEndsOn: "2027-01-15", nextCharge: null, nextPlan: null, hasCustomer: true, canCancel: true, awaitingPayment: false, plans: [], pending: null,
  };

  it("summarizes each state in pt-BR", () => {
    expect(statusSummary(base).title).toBe("Ativa até 15/01");
    expect(statusSummary({ ...base, periodEndsOn: null }).title).toBe("Ativa");
    expect(statusSummary({ ...base, status: "past_due" }).title).toBe("Pagamento pendente");
    expect(statusSummary({ ...base, status: "canceled" }).detail).toContain("até 15/01/2027");
    expect(statusSummary({ ...base, status: "canceled", access: "read_only" }).badge).toBe("Somente leitura");
    expect(statusSummary({ ...base, status: "comp" }).badge).toBe("Cortesia");
  });

  it("never speaks of a free trial", () => {
    for (const status of ["active", "past_due", "canceled", "expired", "comp"] as const) {
      const { badge, title, detail } = statusSummary({ ...base, status });
      expect(`${badge} ${title} ${detail}`, status).not.toMatch(/teste|grátis/i);
    }
  });

  it("builds the banner only for a subscription that ended", () => {
    expect(bannerOf({ ...base, access: "read_only", status: "expired" })).toEqual({ kind: "read_only", text: "Assinatura vencida: modo somente leitura" });
    expect(bannerOf(base)).toBeNull();
    expect(bannerOf({ ...base, status: "past_due" })).toBeNull();
  });

  it("gives an account that never paid no banner: it has a page of its own", () => {
    expect(bannerOf({ ...base, status: "none", access: "read_only" })).toBeNull();
  });
});
