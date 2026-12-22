import { MONTH_SHORT, type IsoDate, type YearMonth } from "@/domain/dates";
import type { Category, Invoice, Transaction } from "@/domain/types";

// Numbers and labels of one card bill, kept pure so they can be tested.

export type InvoiceFigures = {
  /** Purchases and refunds of the bill, as money owed (positive). */
  itemsCents: number;
  /** Left over from the previous bill (positive = still owed, negative = credit). */
  previousCents: number;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  /** Difference this bill passed on to the next one (positive = owed, negative = credit). */
  movedCents: number;
};

/** `record` is the bill as `cardInvoices` sees it (undefined when the bill has no rows yet). */
export function invoiceFigures(items: Transaction[], record: Invoice | undefined): InvoiceFigures {
  let itemsCents = 0;
  let paidCents = 0;
  for (const t of items) {
    if (t.type === "invoice_payment") paidCents -= t.paid ? t.amount_cents : 0;
    else itemsCents -= t.amount_cents;
  }
  const previousCents = record?.carried_cents ? -record.carried_cents : 0;
  const movedCents = record?.moved_cents ?? 0;
  const totalCents = itemsCents + previousCents;
  return { itemsCents, previousCents, totalCents, paidCents, owedCents: Math.max(0, totalCents - paidCents - movedCents), movedCents };
}

export type CategorySlice = { id: number | null; name: string; color: string | null; icon: string | null; totalCents: number; share: number; items: Transaction[] };

/** "Despesas por categoria": expenses of the bill by parent category (subcategories rolled up), biggest first. */
export function expensesByCategory(items: Transaction[], categories: Category[]): { totalCents: number; slices: CategorySlice[] } {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const slices = new Map<number | null, CategorySlice>();
  let totalCents = 0;
  for (const t of items) {
    if (t.type === "invoice_payment" || t.amount_cents >= 0) continue;
    const own = t.category_id === null ? undefined : byId.get(t.category_id);
    const top = (own?.parent_id && byId.get(own.parent_id)) || own;
    const id = top?.id ?? t.category_id;
    const slice = slices.get(id) ?? { id, name: top?.name ?? (id === null ? "Sem categoria" : "Categoria arquivada"), color: top?.color ?? null, icon: top?.icon ?? null, totalCents: 0, share: 0, items: [] };
    slice.totalCents -= t.amount_cents;
    slice.items.push(t);
    slices.set(id, slice);
    totalCents -= t.amount_cents;
  }
  return { totalCents, slices: [...slices.values()].map((s) => ({ ...s, share: s.totalCents / totalCents })).sort((a, b) => b.totalCents - a.totalCents) };
}

const WEEKDAYS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

/** "SEG, 23 NOV"; the year is added when it is not the year the bill is due ("DOM, 13 DEZ 2026" in January 2027's bill). */
export function invoiceDayLabel(date: IsoDate, invoice: YearMonth): string {
  const year = date.slice(0, 4);
  const label = `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${Number(date.slice(8, 10))} ${MONTH_SHORT[Number(date.slice(5, 7)) - 1].toUpperCase()}`;
  return year === invoice.slice(0, 4) ? label : `${label} ${year}`;
}
