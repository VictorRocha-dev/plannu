import { describe, expect, it } from "vitest";
import { brandNamed, brandOf, cardReady, formatExpiry, formatNumber, lastFour, luhn, validateCard } from "@/features/billing/card";

const NOW = new Date(2026, 11, 22);
const OK = { holder: "Maria Souza", number: "4111 1111 1111 1111", expiry: "12/28", cvv: "123" };

describe("card brand", () => {
  it.each([
    ["4111111111111111", "visa"],
    ["5555555555554444", "mastercard"],
    ["2223003122003222", "mastercard"],
    ["378282246310005", "amex"],
    ["6362970000457013", "elo"],
    ["6062825624254001", "hipercard"],
    ["36227206271667", "diners"],
    ["9", "unknown"],
  ])("%s is %s", (n, brand) => expect(brandOf(n)).toBe(brand));
});

describe("masks", () => {
  it("groups by brand and cuts at its length", () => {
    expect(formatNumber("4111111111111111999")).toBe("4111 1111 1111 1111");
    expect(formatNumber("378282246310005")).toBe("3782 822463 10005");
    expect(formatNumber("41a1")).toBe("411");
  });
  it("shapes the expiry", () => {
    expect(formatExpiry("3")).toBe("03");
    expect(formatExpiry("1228")).toBe("12/28");
    expect(formatExpiry("12/2")).toBe("12/2");
  });
});

describe("validation", () => {
  it("passes Luhn for real numbers only", () => {
    expect(luhn("4111111111111111")).toBe(true);
    expect(luhn("4111111111111112")).toBe(false);
  });
  it("is quiet while typing and speaks once a field looks finished", () => {
    expect(validateCard({ ...OK, number: "4111", expiry: "1", cvv: "1", holder: "Maria" }, NOW).number).toBeUndefined();
    expect(validateCard({ ...OK, number: "4111 1111 1111 1112" }, NOW).number).toMatch(/Confira/);
    expect(validateCard({ ...OK, expiry: "11/26" }, NOW).expiry).toMatch(/vencido/);
    expect(validateCard({ ...OK, expiry: "13/28" }, NOW).expiry).toMatch(/mês/);
    expect(validateCard({ ...OK, expiry: "12/26" }, NOW).expiry).toBeUndefined();
    expect(validateCard({ ...OK, holder: "Maria" }, NOW).holder).toMatch(/nome/);
  });
  it("is ready only when everything is complete", () => {
    expect(cardReady(OK, NOW)).toBe(true);
    expect(cardReady({ ...OK, cvv: "12" }, NOW)).toBe(false);
    expect(cardReady({ ...OK, number: "4111 1111 1111" }, NOW)).toBe(false);
    expect(cardReady({ ...OK, number: "3782 822463 10005", cvv: "123" }, NOW)).toBe(false);
    expect(cardReady({ ...OK, number: "3782 822463 10005", cvv: "1234" }, NOW)).toBe(true);
  });
  it("keeps only the last four digits for display", () => expect(lastFour(OK.number)).toBe("1111"));
});

import { formatCep, formatPhone, isValidCep, isValidPhone } from "@/features/billing/payer";

describe("payer data for a card", () => {
  it("masks the phone and the postal code", () => {
    expect(formatPhone("11912345678")).toBe("(11) 91234-5678");
    expect(formatPhone("1133334444")).toBe("(11) 3333-4444");
    expect(formatPhone("1")).toBe("(1");
    expect(formatCep("01310100")).toBe("01310-100");
  });
  it("accepts only what Asaas accepts", () => {
    expect(isValidPhone("(11) 91234-5678")).toBe(true);
    expect(isValidPhone("(11) 1234")).toBe(false);
    expect(isValidCep("01310-100")).toBe(true);
    expect(isValidCep("0131")).toBe(false);
  });

  it("reads the brand of the card on file as Asaas names it", () => {
    expect(brandNamed("MASTERCARD")).toBe("mastercard");
    expect(brandNamed("AMERICAN EXPRESS")).toBe("amex");
    expect(brandNamed("JCB")).toBe("unknown");
    expect(brandNamed("toString")).toBe("unknown");
  });
});
