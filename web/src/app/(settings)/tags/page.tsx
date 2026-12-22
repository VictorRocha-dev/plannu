import type { Metadata } from "next";
import { TagsView } from "@/features/tags/TagsView";
import { listTags } from "@/server/repo";
import { pageUser } from "@/server/session";

export const metadata: Metadata = { title: "Tags" };

export default async function TagsPage() {
  await pageUser();
  return <TagsView tags={await listTags()} />;
}
