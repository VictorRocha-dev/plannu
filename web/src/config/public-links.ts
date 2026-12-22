// Public (NEXT_PUBLIC_) links the screens may show. Empty means "not available yet": the screens hide the button and say so.

const clean = (value: string | undefined): string | null => {
  const text = value?.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

/** Where the open source code lives (NEXT_PUBLIC_SOURCE_URL). Null until the repository is public. */
export const sourceUrl = (): string | null => clean(process.env.NEXT_PUBLIC_SOURCE_URL);

/** The live demo (NEXT_PUBLIC_DEMO_URL): an app of its own with example data. Null until it is online. */
export const demoUrl = (): string | null => clean(process.env.NEXT_PUBLIC_DEMO_URL);

/** Where the product lives (NEXT_PUBLIC_SITE_URL, then AUTH_URL), for canonical, Open Graph and the sitemap. No trailing slash. */
export const siteUrl = (): string => (clean(process.env.NEXT_PUBLIC_SITE_URL) ?? clean(process.env.AUTH_URL) ?? "http://localhost:5175").replace(/\/+$/, "");

/**
 * The address search engines and assistants should use for the public pages (NEXT_PUBLIC_SITE_URL only, no trailing slash).
 * Null while it is not set: then nothing publishes an address (no canonical, no sitemap) and the pages ask not to be indexed,
 * so a staging server or a forgotten variable never puts a wrong address in a search index. Unlike `siteUrl`, no fallback.
 */
export const publicSiteUrl = (): string | null => clean(process.env.NEXT_PUBLIC_SITE_URL)?.replace(/\/+$/, "") ?? null;

/** The address of Plannu's MCP server (NEXT_PUBLIC_MCP_URL). Null until it is online. */
export const mcpUrl = (): string | null => clean(process.env.NEXT_PUBLIC_MCP_URL);

/** The Belvo connector in the Claude directory, the read-only Open Finance connector. */
export const BELVO_CONNECTOR_URL = "https://claude.ai/directory/belvo";

/** The part of /precos about hosting it yourself. */
export const SELF_HOST_HREF = "/precos#no-seu-servidor";

/** Where a person asks to delete the account (it happens 7 days later). */
export const DELETE_ACCOUNT_HREF = "/conta#excluir";
