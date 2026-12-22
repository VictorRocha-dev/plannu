import type { Metadata } from "next";
import { CardsView } from "@/features/cards/CardsView";
import { listCards } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Cartões" };

export default async function CardsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await pageUser();
  const sp = await searchParams;
  return <CardsView cards={await listCards({ includeArchived: true })} openNew={sp.novo === "1"} />;
}
