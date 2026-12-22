import { addMonths, dayOf, monthOf, type IsoDate, type YearMonth } from "./dates";

export type CardCycle = { closingDay: number; dueDay: number };

/**
 * Invoice a card purchase falls into, named by the month its bill is due ("Fatura de Janeiro").
 * A purchase on or after the closing day goes to the next cycle. When the due day is not after the closing day,
 * the bill is due in the month after it closes.
 */
export function invoiceMonthFor(purchase: IsoDate, card: CardCycle): YearMonth {
  const day = Number(purchase.slice(8, 10));
  const closesIn = day >= card.closingDay ? addMonths(monthOf(purchase), 1) : monthOf(purchase);
  return card.dueDay > card.closingDay ? closesIn : addMonths(closesIn, 1);
}

/** Due date of an invoice. */
export const invoiceDueDate = (invoice: YearMonth, card: CardCycle): IsoDate => dayOf(invoice, card.dueDay);

/** Closing date of an invoice. */
export function invoiceClosingDate(invoice: YearMonth, card: CardCycle): IsoDate {
  const closesIn = card.dueDay > card.closingDay ? invoice : addMonths(invoice, -1);
  return dayOf(closesIn, card.closingDay);
}

export type InvoiceStatus = "open" | "closed" | "paid" | "overdue" | "future";

/** Status shown on the invoice header, from its dates, total and what was paid. */
export function invoiceStatus(args: { invoice: YearMonth; card: CardCycle; totalCents: number; paidCents: number; today: IsoDate }): InvoiceStatus {
  const { invoice, card, totalCents, paidCents, today } = args;
  const owed = -totalCents;
  if (owed > 0 && paidCents >= owed) return "paid";
  if (owed <= 0 && paidCents > 0) return "paid";
  const closing = invoiceClosingDate(invoice, card);
  const due = invoiceDueDate(invoice, card);
  const previousClosing = invoiceClosingDate(addMonths(invoice, -1), card);
  if (today < previousClosing) return "future";
  if (today < closing) return "open";
  if (today > due && owed > paidCents) return "overdue";
  if (owed <= 0) return "paid";
  return "closed";
}
