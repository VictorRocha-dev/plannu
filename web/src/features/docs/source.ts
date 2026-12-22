import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";

// The public documentation: MDX pages in web/content/docs (ordered by meta.json), served at /docs.
const docs = defineDocs({ dir: "content/docs" });

export const source = loader(docs.toFumadocsSource(), { baseUrl: "/docs" });
