import type { NextAuthConfig } from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { tokensFromAccount, withFreshTokens } from "@/server/auth-keycloak";

/**
 * What the proxy needs to read a session: JWT settings, pages and the shape of the session. No database anywhere (the account is
 * the API's); src/auth.ts adds the sign-in rule on top. The proxy also renews the
 * Keycloak access token (jwt callback), because it can set the cookie that carries the rotated refresh token.
 */
export const authConfig = {
  providers: [Keycloak],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login", newUser: "/criar-conta" },
  trustHost: true,
  callbacks: {
    async jwt({ token, account }) {
      // The demo used to be a session in this same cookie. It is an app of its own now, so what is left of a visit ends here.
      if (token.demo) return null;
      return account ? { ...token, ...tokensFromAccount(account) } : withFreshTokens(token);
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      // Only the error goes to the browser; the tokens stay in the cookie (server side).
      session.error = token.error;
      return session;
    },
  },
} satisfies NextAuthConfig;

declare module "next-auth" {
  interface Session {
    user: { id: string; name?: string | null; email?: string | null; image?: string | null };
    /** The Keycloak refresh failed: the user has to log in again. */
    error?: "RefreshTokenError";
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    /** Set by versions that kept the demo in this cookie. */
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
