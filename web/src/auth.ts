import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import type { EmailConfig } from "next-auth/providers/email";
import { authConfig } from "@/auth.config";
import { googleSignInAvailable, maySignUp } from "@/server/auth-mode";
import { getControl } from "@/server/control/db";
import { findUserByEmail, findUserById, touchSignIn } from "@/server/tenancy/accounts";
import { controlAdapter } from "@/server/tenancy/adapter";
import { normalizeEmail, ownerEmail } from "@/server/tenancy/refs";
import { emailSignInAvailable, sendSignInEmail } from "@/server/tenancy/sign-in-email";

/**
 * Auth.js v5: Google, or a link by e-mail (SMTP; printed to the console in development without SMTP_USER/SMTP_PASS). JWT
 * sessions whose `sub` is the id of the user in the control database. Reads AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET,
 * AUTH_URL and the SMTP_* variables. Who may get in: an existing account, the owner, and new e-mails as SIGNUP_MODE says.
 */

/** Existing accounts always sign in; a new e-mail only as the sign-up mode allows. */
async function mayEnter(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  if (normalized === ownerEmail() || maySignUp(normalized)) return true;
  return (await findUserByEmail(await getControl(), normalized))?.status === "active";
}

/** Sign-in by a link e-mailed over SMTP (see sign-in-email.ts). Tokens live in the control database (adapter). */
const emailProvider: EmailConfig = {
  id: "email",
  type: "email",
  name: "E-mail",
  from: process.env.SMTP_FROM_EMAIL ?? "",
  maxAge: 24 * 60 * 60,
  async sendVerificationRequest({ identifier, url }) {
    await sendSignInEmail({ to: identifier, url });
  },
  options: {},
};

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  adapter: controlAdapter(),
  // Google confirms the e-mail (checked below), so an account made by e-mail link is the same account with Google.
  providers: [...(googleSignInAvailable() ? [Google({ allowDangerousEmailAccountLinking: true })] : []), ...(emailSignInAvailable() ? [emailProvider] : [])],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile, user }) {
      if (account?.provider === "google") return profile?.email_verified === true && mayEnter(profile.email);
      if (account?.provider === "email") return mayEnter(user.email);
      return false;
    },
    async jwt({ token, user, trigger, profile }) {
      if (user?.id) {
        token.sub = user.id;
        token.terms = user.termsAccepted === true;
        await touchSignIn(await getControl(), user.id, typeof profile?.picture === "string" ? profile.picture : null).catch((err) => console.error(err));
      } else if (trigger === "update" && token.sub) {
        // Never trust what the browser sends: the name and the terms come from the database.
        const found = await findUserById(await getControl(), token.sub);
        if (found) {
          token.name = found.name ?? token.name;
          token.terms = Boolean(found.terms_accepted_at);
        }
      }
      return token;
    },
  },
});
