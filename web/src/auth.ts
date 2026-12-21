import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { authConfig } from "@/auth.config";
import { signInAllowed } from "@/server/auth-keycloak";
import { maySignUp } from "@/server/auth-mode";
import { getControl } from "@/server/control/db";
import { findUserByEmail, findUserById, touchSignIn } from "@/server/tenancy/accounts";
import { controlAdapter } from "@/server/tenancy/adapter";
import { normalizeEmail, ownerEmail } from "@/server/tenancy/refs";

/**
 * Auth.js v5 as the BFF of Keycloak (realm `plannu`): Keycloak shows the login page (Google or a link by e-mail), Auth.js keeps
 * the session in its encrypted JWT cookie, with the Keycloak tokens inside, and `sub` is the id of the user in the control
 * database. Reads AUTH_SECRET, AUTH_URL and AUTH_KEYCLOAK_ID, AUTH_KEYCLOAK_SECRET, AUTH_KEYCLOAK_ISSUER. Who may get in:
 * an existing account, the owner, and new e-mails as SIGNUP_MODE says.
 */

/** Existing accounts always sign in; a new e-mail only as the sign-up mode allows. */
async function mayEnter(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  if (normalized === ownerEmail() || maySignUp(normalized)) return true;
  return (await findUserByEmail(await getControl(), normalized))?.status === "active";
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  adapter: controlAdapter(),
  // Keycloak confirms the e-mail (checked below), so the same address is the same account whichever way it came in.
  providers: [Keycloak({ allowDangerousEmailAccountLinking: true })],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile }) {
      if (account?.provider === "keycloak") return signInAllowed(profile, mayEnter);
      return false;
    },
    async jwt(params) {
      const { user, trigger, profile } = params;
      const token = await authConfig.callbacks.jwt(params);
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
