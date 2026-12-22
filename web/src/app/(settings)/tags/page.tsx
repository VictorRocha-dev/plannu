import type { Metadata } from "next";
import { TagsView } from "@/features/tags/TagsView";
import { listTags } from "@/server/api/catalog";
import { withApi } from "@/server/api/page";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Tags" };

export default withApi(async function TagsPage() {
  await pageUser();
  return <TagsView tags={await listTags()} />;
});
