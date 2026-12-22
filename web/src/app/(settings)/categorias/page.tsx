import type { Metadata } from "next";
import { CategoriesView } from "@/features/categories/CategoriesView";
import { categoryUsage, listCategories } from "@/server/api/catalog";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Categorias" };

export default withApi(async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser();
  const sp = await searchParams;
  const [categories, usage] = await Promise.all([listCategories({ includeArchived: true }), categoryUsage()]);
  return <CategoriesView categories={categories.filter((c) => c.kind !== "system")} usage={usage} kind={sp.tipo === "receitas" ? "income" : "expense"} />;
});
