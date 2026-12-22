import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { authConfig } from "@/auth.config";
import { signInAllowed } from "@/server/auth-keycloak";

/**
 * Auth.js v5 as the BFF of Keycloak (realm `plannu`): Keycloak shows the login page (Google or a link by e-mail), Auth.js keeps
 * the session in its encrypted JWT cookie, with the Keycloak tokens inside, and `sub` is the Keycloak user. There is no database
 * here: the account (name, terms, deletion) is the API's (GET /me, see server/session.ts), and who may create an account is
 * Keycloak's to decide. Reads AUTH_SECRET, AUTH_URL and AUTH_KEYCLOAK_ID, AUTH_KEYCLOAK_SECRET, AUTH_KEYCLOAK_ISSUER.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [Keycloak],
  callbacks: {
    ...authConfig.callbacks,
    signIn({ account, profile }) {
      return account?.provider === "keycloak" && signInAllowed(profile);
    },
  },
});
