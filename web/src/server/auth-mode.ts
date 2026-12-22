// Auth switches shared by the proxy, the Route Handlers and the pages (no Next or Auth.js imports here).

/**
 * Local use without login, as the owner: AUTH_DISABLED=true turns the sign-in off, but never in production and never on
 * Vercel (VERCEL is set there), so a stray variable cannot open a deployed app.
 */
export const authBypassed = () => process.env.AUTH_DISABLED === "true" && process.env.NODE_ENV !== "production" && !process.env.VERCEL;

/** ALLOWED_EMAILS: comma-separated, case-insensitive. Empty allows nobody. */
function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

export type SignupMode = "open" | "allowlist";

/** SIGNUP_MODE: "open" lets any verified e-mail create an account; anything else keeps sign-up to ALLOWED_EMAILS. */
const signupMode = (): SignupMode => (process.env.SIGNUP_MODE?.trim().toLowerCase() === "open" ? "open" : "allowlist");

/** Whether a new account may be created for this e-mail (existing accounts always sign in). */
export const maySignUp = (email: string | null | undefined) => Boolean(email) && (signupMode() === "open" || isAllowedEmail(email));

/** Only same-site relative paths are accepted as a post-login destination. */
export const safeCallbackUrl = (value: string | string[] | undefined | null): string => {
  const v = Array.isArray(value) ? value[0] : value;
  // Browsers drop tabs and line breaks and read "\\" as "/", so "/<tab>/evil.com" would leave the site: anything with a
  // control character or a backslash is refused, and what is left must resolve to this same origin.
  if (!v || !v.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(v)) return "/";
  const base = "http://plannu.invalid";
  return URL.canParse(v, base) && new URL(v, base).origin === base ? v : "/";
};
