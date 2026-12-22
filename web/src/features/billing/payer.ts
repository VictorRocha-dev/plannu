// The extra data a card payment asks of the payer (Asaas needs it to approve the charge): phone with area code, postal code and the
// address number. Pure masks and checks; nothing is stored.

import { digitsOf } from "./card";

/** "11912345678" as "(11) 91234-5678"; a landline has one digit less. */
export function formatPhone(input: string): string {
  const d = digitsOf(input).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  const split = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, split)}${d.length > split ? `-${d.slice(split)}` : ""}`;
}

export const isValidPhone = (input: string) => [10, 11].includes(digitsOf(input).length);

/** "01310100" as "01310-100". */
export function formatCep(input: string): string {
  const d = digitsOf(input).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const isValidCep = (input: string) => digitsOf(input).length === 8;
