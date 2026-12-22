import { describe, expect, it } from "vitest";
import { formatCpf, isValidCpf } from "@/features/billing/cpf";
import { bannerOf, statusSummary } from "@/features/billing/labels";
import { monthlyYearCents, PLANS, planOfCharge, TRIAL_DAYS, yearlySavingsCents, yearlySavingsPercent } from "@/features/billing/pricing";
import { centsToValue, valueToCents } from "@/server/billing/asaas";
import type { BillingOverview } from "@/server/billing/service";

describe("pricing", () => {
  it("has the owner's prices in cents", () => {
    expect(TRIAL_DAYS).toBe(7);
    expect(PLANS.monthly).toMatchObject({ chargeCents: 2600, monthlyCents: 2600, months: 1 });
    expect(PLANS.yearly).toMatchObject({ chargeCents: 23880, monthlyCents: 1990, months: 12 });
  });

  it("the yearly charge is twelve months at R$ 19,90", () => {
    expect(PLANS.yearly.monthlyCents * 12).toBe(PLANS.yearly.chargeCents);
  });

  it("yearly saves R$ 73,20 a year, about 23%", () => {
    expect(monthlyYearCents()).toBe(31200);
    expect(yearlySavingsCents()).toBe(7320);
    expect(yearlySavingsPercent()).toBe(23);
  });

  it("finds the plan of a charge by its amount", () => {
    expect(planOfCharge(2600)).toBe("monthly");
    expect(planOfCharge(23880)).toBe("yearly");
    expect(planOfCharge(1990)).toBeNull();
  });

  it("converts cents to Asaas values and back without float drift", () => {
    expect(centsToValue(2600)).toBe(26);
    expect(centsToValue(23880)).toBe(238.8);
    expect(valueToCents(238.8)).toBe(23880);
    expect(valueToCents(19.9)).toBe(1990);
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
    status: "trialing", access: "full", plan: null, trialEndsOn: "2026-12-20", trialDaysLeft: 5, periodEndsOn: null, nextCharge: null, hasCustomer: false, canCancel: false,
  };

  it("summarizes each state in pt-BR", () => {
    expect(statusSummary(base).title).toBe("Teste grátis: faltam 5 dias");
    expect(statusSummary({ ...base, trialDaysLeft: 1 }).title).toBe("Teste grátis: falta 1 dia");
    expect(statusSummary({ ...base, trialDaysLeft: 0 }).title).toBe("Teste grátis: termina hoje");
    expect(statusSummary({ ...base, status: "active", periodEndsOn: "2027-01-15" }).title).toBe("Ativa até 15/01");
    expect(statusSummary({ ...base, status: "past_due" }).title).toBe("Pagamento pendente");
    expect(statusSummary({ ...base, status: "canceled", periodEndsOn: "2027-01-15" }).detail).toContain("até 15/01/2027");
    expect(statusSummary({ ...base, status: "canceled", access: "read_only" }).badge).toBe("Somente leitura");
  });

  it("builds the banner", () => {
    expect(bannerOf(base)).toEqual({ kind: "trial", text: "Seu teste termina em 5 dias" });
    expect(bannerOf({ ...base, trialDaysLeft: 1 })?.text).toBe("Seu teste termina em 1 dia");
    expect(bannerOf({ ...base, access: "read_only" })).toEqual({ kind: "read_only", text: "Assinatura vencida: modo somente leitura" });
    expect(bannerOf({ ...base, status: "active" })).toBeNull();
    expect(bannerOf({ ...base, status: "past_due" })).toBeNull();
  });
});
