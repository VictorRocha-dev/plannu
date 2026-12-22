import "server-only";
import { encode } from "next-auth/jwt";
import { keycloakIssuer, tokenEndpoint } from "./auth-keycloak";
import { TERMS_VERSION } from "@/config/legal";
import { sql, type DB } from "./sql";

// The live demo: one shared example account that anybody can open and nobody can change. The server signs the visitor in
// with a Keycloak client that has no user (client credentials), so there is no password, no e-mail and no account to take
// over. The API treats the token of that client as the demo (read only, fixed identity); see api module `demo`.

/** The one demo user of the control database. Its id is what the session carries as `sub`. */
export const DEMO_USER_ID = "plannu-demo-visitor";
export const DEMO_EMAIL = "demo@plannu.invalid";
export const DEMO_NAME = "Marina Teixeira";

/** A visit lasts this long; then /demo gives a new one (the token of the client is short-lived on purpose). */
export const DEMO_SESSION_SECONDS = 30 * 60;

/** The demo is on only where its secret is set (DEMO_CLIENT_SECRET); the API has its own switch. */
export const demoEnabled = () => Boolean(process.env.DEMO_CLIENT_SECRET?.trim());

export type DemoToken = { accessToken: string; expiresAt: number };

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
  return { accessToken: body.access_token, expiresAt: nowSeconds + (body.expires_in ?? DEMO_SESSION_SECONDS) };
}

/**
 * The demo user in the control database: active, terms accepted, and no subscription row (it must never look like a paying
 * or trial account here). Safe to repeat.
 */
export async function ensureDemoUser(control: DB, now = new Date()): Promise<void> {
  const at = now.toISOString();
  await sql(control).run(
    `INSERT INTO users (id, email, name, created_at, status, db_ref, terms_accepted_at, terms_version)
     VALUES (?, ?, ?, ?, 'active', '', ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = 'active', name = excluded.name, terms_accepted_at = coalesce(users.terms_accepted_at, excluded.terms_accepted_at), terms_version = coalesce(users.terms_version, excluded.terms_version)`,
    [DEMO_USER_ID, DEMO_EMAIL, DEMO_NAME, at, at, TERMS_VERSION],
  );
}

/** The cookie name Auth.js reads (it is also the salt of the encrypted token). */
export const sessionCookieName = (secure: boolean) => `${secure ? "__Secure-" : ""}authjs.session-token`;

/**
 * The Auth.js session cookie of a demo visit, minted here instead of by a login: the same encrypted JWT the app reads
 * everywhere else, with `demo: true`, the token of the client and no refresh token (when it expires the visit ends).
 */
export async function demoSessionCookie(token: DemoToken, secure: boolean, secret = process.env.AUTH_SECRET ?? "") {
  const name = sessionCookieName(secure);
  const maxAge = Math.max(60, Math.min(DEMO_SESSION_SECONDS, token.expiresAt - Math.floor(Date.now() / 1000)));
  const value = await encode({
    token: { sub: DEMO_USER_ID, name: DEMO_NAME, email: DEMO_EMAIL, terms: true, demo: true, accessToken: token.accessToken, expiresAt: token.expiresAt },
    secret,
    salt: name,
    maxAge,
  });
  return { name, value, maxAge };
}
