// The pure rules of the card form: brand, masks and validation as you type. Nothing here stores or sends anything; the numbers
// live in the form's memory only (see CardForm) and this file is only functions over strings.

export type CardBrand = "visa" | "mastercard" | "amex" | "elo" | "hipercard" | "diners" | "unknown";

export const BRAND_LABEL: Record<CardBrand, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  elo: "Elo",
  hipercard: "Hipercard",
  diners: "Diners",
  unknown: "Cartão",
};

/** The brand Asaas names in the card on file ("VISA", "MASTERCARD"...). */
export const brandNamed = (name: string): CardBrand => {
  const key = name.trim().toLowerCase();
  if (key === "american express" || key === "american_express") return "amex";
  return Object.hasOwn(BRAND_LABEL, key) ? (key as CardBrand) : "unknown";
};

export const digitsOf = (text: string) => text.replace(/\D/g, "");

const ELO_PREFIXES = ["401178", "401179", "431274", "438935", "451416", "457393", "457631", "457632", "504175", "506699", "5067", "509", "627780", "636297", "636368", "650", "6516", "6550"];

/** The brand from the first digits (it settles as more are typed). Elo is checked first: its ranges sit inside Visa and Mastercard. */
export function brandOf(number: string): CardBrand {
  const d = digitsOf(number);
  if (ELO_PREFIXES.some((p) => d.startsWith(p))) return "elo";
  if (/^(606282|3841)/.test(d)) return "hipercard";
  if (/^3[47]/.test(d)) return "amex";
  if (/^(36|38|30[0-5])/.test(d)) return "diners";
  if (/^(5[1-5]|2(22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720))/.test(d)) return "mastercard";
  if (/^4/.test(d)) return "visa";
  return "unknown";
}

/** How many digits the number has and how they are grouped. */
export function shapeOf(brand: CardBrand): { length: number; groups: number[]; cvv: number } {
  if (brand === "amex") return { length: 15, groups: [4, 6, 5], cvv: 4 };
  if (brand === "diners") return { length: 14, groups: [4, 6, 4], cvv: 3 };
  return { length: 16, groups: [4, 4, 4, 4], cvv: 3 };
}

/** "4111111111111111" as "4111 1111 1111 1111", cut at the brand's length. */
export function formatNumber(input: string): string {
  const d = digitsOf(input);
  const { length, groups } = shapeOf(brandOf(d));
  const cut = d.slice(0, length);
  const parts: string[] = [];
  let at = 0;
  for (const size of groups) {
    if (at >= cut.length) break;
    parts.push(cut.slice(at, at + size));
    at += size;
  }
  return parts.join(" ");
}

/** Luhn: the check every real card number passes. */
export function luhn(number: string): boolean {
  const d = digitsOf(number);
  if (d.length < 12) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

/** "1228" as "12/28"; a first digit above 1 becomes "0N", so "3" is already "03/". */
export function formatExpiry(input: string): string {
  let d = digitsOf(input).slice(0, 4);
  if (d.length === 1 && Number(d) > 1) d = `0${d}`;
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

export function parseExpiry(text: string): { month: number; year: number } | null {
  const d = digitsOf(text);
  if (d.length !== 4) return null;
  return { month: Number(d.slice(0, 2)), year: 2000 + Number(d.slice(2)) };
}

export interface CardFields {
  holder: string;
  number: string;
  expiry: string;
  cvv: string;
}

export type CardErrors = Partial<Record<keyof CardFields, string>>;

/** What is wrong with each field, only once it looks finished (so the person is not scolded while still typing). */
export function validateCard(f: CardFields, now = new Date()): CardErrors {
  const errors: CardErrors = {};
  const brand = brandOf(f.number);
  const shape = shapeOf(brand);
  const digits = digitsOf(f.number);
  if (digits.length >= shape.length && !luhn(digits)) errors.number = "Confira o número do cartão.";
  const expiry = parseExpiry(f.expiry);
  if (digitsOf(f.expiry).length === 4) {
    if (!expiry || expiry.month < 1 || expiry.month > 12) errors.expiry = "Confira o mês e o ano.";
    else if (expiry.year * 12 + expiry.month < now.getFullYear() * 12 + now.getMonth() + 1) errors.expiry = "Esse cartão está vencido.";
  }
  if (digitsOf(f.cvv).length >= shape.cvv && digitsOf(f.cvv).length !== shape.cvv) errors.cvv = `São ${shape.cvv} dígitos.`;
  if (f.holder.trim().length > 0 && f.holder.trim().split(/\s+/).length < 2) errors.holder = "Escreva o nome como está no cartão.";
  return errors;
}

/** Ready to send: every field filled, valid and complete. */
export function cardReady(f: CardFields, now = new Date()): boolean {
  const shape = shapeOf(brandOf(f.number));
  const d = digitsOf(f.number);
  const hasErrors = Object.values(validateCard(f, now)).some(Boolean);
  return !hasErrors && d.length === shape.length && luhn(d) && digitsOf(f.expiry).length === 4 && digitsOf(f.cvv).length === shape.cvv && f.holder.trim().split(/\s+/).length >= 2;
}

/** The last four digits and the brand: all that may be shown again after the card was sent. */
export const lastFour = (number: string) => digitsOf(number).slice(-4);
