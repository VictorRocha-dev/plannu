import "server-only";
import { headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import { type KeycloakTokens, withFreshTokens } from "./auth-keycloak";
import { DEMO_APP } from "@/config/app-base";
import { authBypassed } from "./auth-mode";
import { demoToken } from "./demo";

/** How long a token from E2E_TOKEN_URL is reused (the issuer's tokens last an hour). */
const TEST_TOKEN_MS = 60_000;
const g = globalThis as unknown as { plannuTestToken?: Map<string, { at: number; tokens: KeycloakTokens }> };

/** Who the harness signs in as: the cookie plannu-e2e-user (admin, unpaid), a test can set it; without it, the one test user. */
const E2E_USER = /(?:^|;\s*)plannu-e2e-user=(admin|unpaid|expired|(?:pay|gr|acc)-[a-z0-9]{1,16})(?:;|$)/;

/** Test harness only: the person the cookie plannu-e2e-user names (null: the default test user). */
export async function e2eUser(): Promise<string | null> {
  if (!authBypassed()) return null;
  const cookie = await Promise.resolve()
    .then(async () => (await headers()).get("cookie"))
    .catch(() => null);
  return E2E_USER.exec(cookie ?? "")?.[1] ?? null;
}

/**
 * Test harness only: a token fetched from E2E_TOKEN_URL (for the user the cookie plannu-e2e-user names, if any). It is used
 * only when the sign-in is bypassed (authBypassed(), which is never true in production or on Vercel) and the variable is set;
 * anywhere else the variable and the cookie are ignored.
 */
async function testTokens(): Promise<KeycloakTokens | null> {
  const base = process.env.E2E_TOKEN_URL?.trim();
  if (!base || !authBypassed()) return null;
  // headers() is not available inside after() (the market refresh): there the harness user is the default one.
  const cookie = await Promise.resolve()
    .then(async () => (await headers()).get("cookie"))
    .catch(() => null);
  const user = E2E_USER.exec(cookie ?? "")?.[1];
  const url = user ? `${base}${base.includes("?") ? "&" : "?"}user=${user}` : base;
  const cache = (g.plannuTestToken ??= new Map());
  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < TEST_TOKEN_MS) return cached.tokens;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`E2E_TOKEN_URL answered ${response.status}`);
  const { access_token: accessToken } = (await response.json()) as { access_token?: string };
  if (!accessToken) throw new Error("E2E_TOKEN_URL answered without an access token");
  const tokens: KeycloakTokens = { accessToken };
  cache.set(url, { at: Date.now(), tokens });
  return tokens;
}

/**
 * The Keycloak tokens of the current request, read from the encrypted session cookie (they are never in the session object
 * the browser gets). The access token is refreshed if it is about to expire. Null without a session. The demo never reads the
 * cookie: on the same address it may belong to somebody signed in to the product.
 */
export async function currentTokens({ refresh = true }: { refresh?: boolean } = {}): Promise<KeycloakTokens | null> {
  if (DEMO_APP) return demoToken();
  const fromHarness = await testTokens();
  if (fromHarness) return fromHarness;
  const token = await getToken({ req: { headers: await headers() }, secret: process.env.AUTH_SECRET, secureCookie: (process.env.AUTH_URL ?? "").startsWith("https://") });
  if (!token) return null;
  const fresh = refresh ? await withFreshTokens(token as KeycloakTokens) : (token as KeycloakTokens);
  return { accessToken: fresh.accessToken, refreshToken: fresh.refreshToken, idToken: fresh.idToken, expiresAt: fresh.expiresAt, error: fresh.error };
}
