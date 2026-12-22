import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/**
 * What the proxy needs to read a session: JWT settings, pages and the shape of the session. No database here (the proxy
 * never signs anyone in); src/auth.ts adds the control database, the e-mail link and the sign-in rules on top.
 */
export const authConfig = {
  providers: [Google],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login", verifyRequest: "/login", newUser: "/criar-conta" },
  trustHost: true,
  callbacks: {
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.termsAccepted = token.terms === true;
      return session;
    },
  },
} satisfies NextAuthConfig;

declare module "next-auth" {
  interface Session {
    user: { id: string; termsAccepted: boolean; name?: string | null; email?: string | null; image?: string | null };
  }
  interface User {
    termsAccepted?: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    /** The terms of use were accepted ("Criar conta" done). */
    terms?: boolean;
  }
}
