import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayIso } from "@/domain/dates";
import { CardDetailView } from "@/features/cards/CardDetailView";
import { cardInvoices, cardSummary, getCard } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Cartão" };

export default async function CardDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser();
  const card = await getCard(Number((await params).id));
  if (!card) notFound();
  const { ano } = await searchParams;
  const today = todayIso();
  const invoices = await cardInvoices(card);
  return <CardDetailView card={await cardSummary(card, today, invoices)} invoices={invoices} year={ano && /^\d{4}$/.test(ano) ? Number(ano) : Number(today.slice(0, 4))} today={today} />;
}
