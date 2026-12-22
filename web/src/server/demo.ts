import "server-only";
import { keycloakIssuer, tokenEndpoint } from "./auth-keycloak";

// The live demo: one shared example account that anybody can open and nobody can change. It is an app of its own at /demo
// (config/app-base.ts) with no login and no session: the visitor holds nothing, and this server reads the example data with
// the token of a Keycloak client that has no user (client credentials). The API treats that token as the demo (read only,
// fixed identity); see api module `demo`.

/** Who every visitor of the demo is. */
export const DEMO_USER_ID = "plannu-demo-visitor";
export const DEMO_EMAIL = "demo@plannu.invalid";
export const DEMO_NAME = "Marina Teixeira";

/** A token is changed for a new one this long before it runs out, so no request leaves with one about to expire. */
const RENEW_BEFORE_SECONDS = 60;

type DemoToken = { accessToken: string; expiresAt: number };

/** client_credentials grant of the demo client. Throws when Keycloak refuses or does not answer. */
export async function requestDemoToken(fetchImpl: typeof fetch = fetch, nowSeconds = Math.floor(Date.now() / 1000)): Promise<DemoToken> {
  const response = await fetchImpl(tokenEndpoint(keycloakIssuer()), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.DEMO_CLIENT_ID?.trim() || "plannu-demo",
      client_secret: process.env.DEMO_CLIENT_SECRET ?? "",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new Error(`Keycloak refused the demo token (${response.status}).`);
  return { accessToken: body.access_token, expiresAt: nowSeconds + (body.expires_in ?? 60) };
}

let current: Promise<DemoToken> | null = null;

/** The one token of this server, shared by every visit and renewed when it is about to run out. A failure is not kept. */
export async function demoToken(request: () => Promise<DemoToken> = requestDemoToken): Promise<DemoToken> {
  const held = current;
  if (held) {
    const token = await held.catch(() => null);
    if (token && token.expiresAt - RENEW_BEFORE_SECONDS > Date.now() / 1000) return token;
    // Somebody else may have asked for a new one while this waited.
    if (current !== held && current) return current;
  }
  current = request();
  return current;
}
