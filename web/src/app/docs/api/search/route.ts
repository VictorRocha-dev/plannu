import { createFromSource } from "fumadocs-core/search/server";
import { source } from "@/features/docs/source";

// Search runs in this server over the pages themselves (no external service). The default tokenizer works with Portuguese.
export const { GET } = createFromSource(source);
