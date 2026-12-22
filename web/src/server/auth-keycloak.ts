// Keycloak tokens in the Auth.js JWT: pure functions (no Next or Auth.js imports), so the proxy, auth.ts, the server
// helpers and the tests share them. Pattern: https://authjs.dev/guides/refresh-token-rotation (JWT strategy).

export type KeycloakTokens = {
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
  /** Access token expiry, seconds since the epoch. */
  expiresAt?: number;
  error?: "RefreshTokenError";
};

/** The access token is renewed this many seconds before it expires, so a request never carries a dying token. */
export const REFRESH_SKEW_SECONDS = 30;

/** How long a finished refresh is remembered: it serves the other requests that still carry the old (rotated) refresh token. */
const REMEMBER_MS = 60_000;

export const keycloakIssuer = () => (process.env.AUTH_KEYCLOAK_ISSUER ?? "").replace(/\/+$/, "");

export const tokenEndpoint = (issuer: string) => `${issuer}/protocol/openid-connect/token`;

/**
 * Whether a Keycloak profile may sign in: its e-mail is verified. Who may have an account at all is Keycloak's to say (the realm's
 * registration and identity providers); the API creates the account on the first call.
 */
export function signInAllowed(profile: { email?: string | null; email_verified?: unknown } | undefined): boolean {
  return Boolean(profile?.email) && profile?.email_verified === true;
}

/** The tokens of the account Auth.js just signed in (`expires_at` is already in seconds). */
export function tokensFromAccount(account: { access_token?: string; refresh_token?: string; id_token?: string; expires_at?: number }): KeycloakTokens {
  return { accessToken: account.access_token, refreshToken: account.refresh_token, idToken: account.id_token, expiresAt: account.expires_at, error: undefined };
}

export const needsRefresh = (token: KeycloakTokens, nowSeconds = Date.now() / 1000) => token.expiresAt === undefined || nowSeconds >= token.expiresAt - REFRESH_SKEW_SECONDS;

type Refreshed = Required<Pick<KeycloakTokens, "accessToken" | "refreshToken" | "expiresAt">> & Pick<KeycloakTokens, "idToken">;

const g = globalThis as unknown as { plannuRefreshes?: Map<string, { at: number; result: Promise<Refreshed> }> };
const remembered = (g.plannuRefreshes ??= new Map());

/** refresh_token grant. Keycloak rotates: the answer carries a new refresh token and the old one is dead. */
async function requestRefresh(refreshToken: string, fetchImpl: typeof fetch): Promise<Refreshed> {
  const response = await fetchImpl(tokenEndpoint(keycloakIssuer()), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AUTH_KEYCLOAK_ID ?? "",
      client_secret: process.env.AUTH_KEYCLOAK_SECRET ?? "",
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json()) as { access_token?: string; refresh_token?: string; id_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new Error(`Keycloak refused the refresh (${response.status}).`);
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? refreshToken,
    idToken: body.id_token,
    expiresAt: Math.floor(Date.now() / 1000) + (body.expires_in ?? 300),
  };
}

/**
 * The token with a fresh access token. Valid: returned as is. Expired: refreshed once per refresh token (concurrent callers,
 * and the page render right after the proxy, share the same call; a rotated token can only be used once). A failed refresh
 * marks `error`, which sends the user to log in again.
 */
export async function withFreshTokens<T extends KeycloakTokens>(token: T, fetchImpl: typeof fetch = fetch): Promise<T> {
  if (token.error || !token.refreshToken || !needsRefresh(token)) return token;
  const used = token.refreshToken;
  const now = Date.now();
  for (const [key, entry] of remembered) if (now - entry.at > REMEMBER_MS) remembered.delete(key);
  let entry = remembered.get(used);
  if (!entry) {
    entry = { at: now, result: requestRefresh(used, fetchImpl) };
    remembered.set(used, entry);
    // A failure is not remembered: the next request tries again (and fails the same way if the token is really dead).
    entry.result.catch(() => remembered.delete(used));
  }
  try {
    return { ...token, ...(await entry.result), error: undefined };
  } catch (err) {
    console.error(err);
    return { ...token, error: "RefreshTokenError" };
  }
}

/** Keycloak's RP-initiated logout (OIDC): ends the SSO session and comes back to `postLogoutRedirectUri`. */
export function endSessionUrl({ issuer, clientId, idToken, postLogoutRedirectUri }: { issuer: string; clientId: string; idToken?: string; postLogoutRedirectUri: string }): string {
  const url = new URL(`${issuer}/protocol/openid-connect/logout`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
  if (idToken) url.searchParams.set("id_token_hint", idToken);
  return url.toString();
}
