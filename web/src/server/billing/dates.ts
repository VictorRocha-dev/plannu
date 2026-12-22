import { todayIso, type IsoDate } from "@/domain/dates";

// Billing dates. A plain date (YYYY-MM-DD) is a whole day in Brasília (UTC-3, no daylight saving since 2019): it lasts
// until 23:59:59.999 of that day. A date-time keeps its own instant.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The instant a billing date ends; null when empty or unreadable. */
export function endOf(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = value.trim();
  if (DATE_ONLY.test(text)) return new Date(`${text}T23:59:59.999-03:00`);
  // SQLite's datetime('now') ("YYYY-MM-DD HH:MM:SS") is UTC.
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text) ? `${text.replace(" ", "T")}Z` : text;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The Brasília day of a billing date (YYYY-MM-DD). */
export function dayOf(value: string | null | undefined): IsoDate | null {
  if (!value) return null;
  if (DATE_ONLY.test(value.trim())) return value.trim();
  const end = endOf(value);
  return end ? todayIso(end) : null;
}

/** The later of two instants (null-safe). */
export const later = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : (a ?? b));

export const plusDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** Whole days from `now` until `end`, rounded up (a trial ending in 3 h has 1 day left); 0 once past. */
export const daysLeft = (end: Date, now: Date) => Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));

/** The later of two plain dates. */
export const laterDay = (a: IsoDate | null, b: IsoDate | null): IsoDate | null => (a && b ? (a > b ? a : b) : (a ?? b));

