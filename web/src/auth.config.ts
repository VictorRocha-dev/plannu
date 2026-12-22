import type { NextAuthConfig } from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { needsRefresh, tokensFromAccount, withFreshTokens } from "@/server/auth-keycloak";

/**
 * What the proxy needs to read a session: JWT settings, pages and the shape of the session. No database here (the proxy
 * never signs anyone in); src/auth.ts adds the control database and the sign-in rules on top. The proxy also renews the
 * Keycloak access token (jwt callback), because it can set the cookie that carries the rotated refresh token.
 */
export const authConfig = {
  providers: [Keycloak],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login", newUser: "/criar-conta" },
  trustHost: true,
  callbacks: {
    async jwt({ token, account }) {
      // A demo visit has no refresh token: when its access token runs out the visit is over (the proxy sends to /demo for a new one).
      if (token.demo) return needsRefresh(token) ? { ...token, error: "RefreshTokenError" } : token;
      return account ? { ...token, ...tokensFromAccount(account) } : withFreshTokens(token);
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.termsAccepted = token.terms === true;
      // Only the error goes to the browser; the tokens stay in the cookie (server side).
      session.error = token.error;
      session.demo = token.demo === true;
      return session;
    },
  },
} satisfies NextAuthConfig;

declare module "next-auth" {
  interface Session {
    user: { id: string; termsAccepted: boolean; name?: string | null; email?: string | null; image?: string | null };
    /** The Keycloak refresh failed: the user has to log in again. */
    error?: "RefreshTokenError";
    /** The live demo: the shared example account, read only. */
    demo?: boolean;
  }
  interface User {
    termsAccepted?: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    /** The terms of use were accepted ("Criar conta" done). */
    terms?: boolean;
    /** A visit to the live demo (see server/demo.ts). */
    demo?: boolean;
    /** Keycloak tokens, server side only (see auth-keycloak.ts). */
    accessToken?: string;
    refreshToken?: string;
    idToken?: string;
    /** Access token expiry, seconds since the epoch. */
    expiresAt?: number;
    error?: "RefreshTokenError";
  }
}
