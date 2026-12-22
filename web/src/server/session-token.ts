import "server-only";
import { headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import { type KeycloakTokens, withFreshTokens } from "./auth-keycloak";
import { authBypassed } from "./auth-mode";

/** How long a token from E2E_TOKEN_URL is reused (the issuer's tokens last an hour). */
const TEST_TOKEN_MS = 60_000;
const g = globalThis as unknown as { plannuTestToken?: { url: string; at: number; tokens: KeycloakTokens } };

/**
 * Test harness only: a token fetched from E2E_TOKEN_URL. It is used only when the sign-in is bypassed (authBypassed(), which
 * is never true in production or on Vercel) and the variable is set; anywhere else the variable is ignored.
 */
async function testTokens(): Promise<KeycloakTokens | null> {
  const url = process.env.E2E_TOKEN_URL?.trim();
  if (!url || !authBypassed()) return null;
  const cached = g.plannuTestToken;
  if (cached && cached.url === url && Date.now() - cached.at < TEST_TOKEN_MS) return cached.tokens;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`E2E_TOKEN_URL answered ${response.status}`);
  const { access_token: accessToken } = (await response.json()) as { access_token?: string };
  if (!accessToken) throw new Error("E2E_TOKEN_URL answered without an access token");
  const tokens: KeycloakTokens = { accessToken };
  g.plannuTestToken = { url, at: Date.now(), tokens };
  return tokens;
}

/**
 * The Keycloak tokens of the current request, read from the encrypted session cookie (they are never in the session object
 * the browser gets). The access token is refreshed if it is about to expire. Null without a session.
 */
export async function currentTokens({ refresh = true }: { refresh?: boolean } = {}): Promise<KeycloakTokens | null> {
  const fromHarness = await testTokens();
  if (fromHarness) return fromHarness;
  const token = await getToken({ req: { headers: await headers() }, secret: process.env.AUTH_SECRET, secureCookie: (process.env.AUTH_URL ?? "").startsWith("https://") });
  if (!token) return null;
  const fresh = refresh ? await withFreshTokens(token as KeycloakTokens) : (token as KeycloakTokens);
  return { accessToken: fresh.accessToken, refreshToken: fresh.refreshToken, idToken: fresh.idToken, expiresAt: fresh.expiresAt, error: fresh.error };
}
