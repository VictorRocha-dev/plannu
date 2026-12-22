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

/** Google sign-in needs its OAuth client (AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET); without it the button is hidden. */
export const googleSignInAvailable = () => Boolean(process.env.AUTH_GOOGLE_ID?.trim() && process.env.AUTH_GOOGLE_SECRET?.trim());

/** Only same-site relative paths are accepted as a post-login destination. */
export const safeCallbackUrl = (value: string | string[] | undefined | null): string => {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/";
};
