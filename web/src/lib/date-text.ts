import { parseDate, type DateValue } from "@internationalized/date";

/** "25112026" → "25/11/2026" while typing. */
export function maskDate(text: string) {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** "25/11/2026" → DateValue, or null when the date does not exist. */
export function parseTypedDate(text: string): DateValue | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const [, day, month, year] = m;
  try {
    const d = parseDate(`${year}-${month}-${day}`);
    return d.day === Number(day) && d.month === Number(month) ? d : null;
  } catch {
    return null;
  }
}

/** DateValue → "dd/mm/aaaa". */
export const toTyped = (d?: DateValue | null) =>
  d ? `${String(d.day).padStart(2, "0")}/${String(d.month).padStart(2, "0")}/${d.year}` : "";
