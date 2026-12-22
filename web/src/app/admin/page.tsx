import type { Metadata } from "next";
import { AdminView, sectionOf } from "@/features/admin/AdminView";
import { CancellationsPanel } from "@/features/admin/CancellationsPanel";
import { GrantsSection } from "@/features/admin/GrantsSection";
import { PeopleSection } from "@/features/admin/PeopleSection";
import { PAGE_SIZE, peopleQueryFrom, SORTS } from "@/features/admin/people";
import { ServerSection } from "@/features/admin/ServerSection";
import { SubscriptionsSection } from "@/features/admin/SubscriptionsSection";
import { adminPage, listAdminUsers, listCancellations, listGrants, readServerStatus, readSubscriptionSummary } from "@/server/api/admin";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Administração" };

type Search = Record<string, string | string[] | undefined>;

// The API says who may come in: without the plannu-admin role its 403 becomes the not-found page (adminPage).
export default adminPage(async function AdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  await pageUser();
  const params = await searchParams;
  const section = sectionOf(params.secao);

  if (section === "pessoas") {
    const query = peopleQueryFrom(params);
    const data = await listAdminUsers({ search: query.search, sort: SORTS[query.sort].api, order: query.order, page: query.page - 1, size: PAGE_SIZE });
    return (
      <AdminView section={section}>
        <PeopleSection data={data} query={query} now={new Date().toISOString()} />
      </AdminView>
    );
  }
  if (section === "acessos") {
    return (
      <AdminView section={section}>
        <GrantsSection grants={await listGrants()} />
      </AdminView>
    );
  }
  if (section === "servidor") {
    return (
      <AdminView section={section}>
        <ServerSection initial={await readServerStatus()} />
      </AdminView>
    );
  }
  // The numbers matter more than the answers: without these the page still opens and says so.
  const [summary, notes] = await Promise.all([readSubscriptionSummary(), listCancellations().catch(() => null)]);
  return (
    <AdminView section={section}>
      <SubscriptionsSection summary={summary} />
      <div className="mt-5">
        <CancellationsPanel notes={notes} />
      </div>
    </AdminView>
  );
});
