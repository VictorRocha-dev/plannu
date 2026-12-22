// The same code is built twice: the product at "/" and the live demo at "/demo" (NEXT_PUBLIC_BASE_PATH, read by next.config
// as `basePath`). Next adds the base to its own links, redirects and files; what is written by hand goes through `withBase`.

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** This build is the live demo: the example data, read only, with no login and no session. */
export const DEMO_APP = BASE_PATH === "/demo";

/** From the demo to the product, always with a plain <a>: Next's <Link> would stay inside the demo. */
export const PRODUCT_HOME = "/";
export const PRODUCT_LOGIN = "/login";

/** The address of a file of /public or of an /api route of this same app. Without it the demo would call the product. */
export const withBase = (path: string) => `${BASE_PATH}${path}`;
