import "server-only";
import { headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import { type KeycloakTokens, withFreshTokens } from "./auth-keycloak";

/**
 * The Keycloak tokens of the current request, read from the encrypted session cookie (they are never in the session object
 * the browser gets). The access token is refreshed if it is about to expire. Null without a session.
 */
export async function currentTokens({ refresh = true }: { refresh?: boolean } = {}): Promise<KeycloakTokens | null> {
  const token = await getToken({ req: { headers: await headers() }, secret: process.env.AUTH_SECRET, secureCookie: (process.env.AUTH_URL ?? "").startsWith("https://") });
  if (!token) return null;
  const fresh = refresh ? await withFreshTokens(token as KeycloakTokens) : (token as KeycloakTokens);
  return { accessToken: fresh.accessToken, refreshToken: fresh.refreshToken, idToken: fresh.idToken, expiresAt: fresh.expiresAt, error: fresh.error };
}
