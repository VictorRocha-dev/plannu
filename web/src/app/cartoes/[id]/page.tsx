import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayIso } from "@/domain/dates";
import { invoiceMonthFor } from "@/domain/invoice";
import { InvoiceView } from "@/features/cards/InvoiceView";
import { cardInvoices, getCard, invoiceItems } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Fatura" };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser();
  const { id } = await params;
  const sp = await searchParams;
  const card = await getCard(Number(id));
  if (!card) notFound();
  const today = todayIso();
  const month = sp.fatura && /^\d{4}-\d{2}$/.test(sp.fatura) ? sp.fatura : invoiceMonthFor(today, { closingDay: card.closing_day, dueDay: card.due_day });
  const [items, invoices] = await Promise.all([invoiceItems(card.id, month), cardInvoices(card)]);
  return <InvoiceView card={card} month={month} items={items} invoices={invoices} today={today} />;
}
