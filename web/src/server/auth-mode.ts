// Auth switches shared by the proxy, the Route Handlers and the pages (no Next or Auth.js imports here).

/**
 * Local use without login, as the owner: AUTH_DISABLED=true turns the sign-in off, but never in production and never on
 * Vercel (VERCEL is set there), so a stray variable cannot open a deployed app.
 */
export const authBypassed = () => process.env.AUTH_DISABLED === "true" && process.env.NODE_ENV !== "production" && !process.env.VERCEL;

/** Only same-site relative paths are accepted as a post-login destination. */
export const safeCallbackUrl = (value: string | string[] | undefined | null): string => {
  const v = Array.isArray(value) ? value[0] : value;
  // Browsers drop tabs and line breaks and read "\\" as "/", so "/<tab>/evil.com" would leave the site: anything with a
  // control character or a backslash is refused, and what is left must resolve to this same origin.
  if (!v || !v.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(v)) return "/";
  const base = "http://plannu.invalid";
  return URL.canParse(v, base) && new URL(v, base).origin === base ? v : "/";
};
