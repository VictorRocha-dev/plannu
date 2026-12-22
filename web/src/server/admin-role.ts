import "server-only";
import { currentTokens } from "./session-token";

/** The Keycloak realm role of the owner of the server; the API lets only tokens with it into /admin. */
export const ADMIN_ROLE = "plannu-admin";

/**
 * The realm roles in the `roles` claim of an access token. The token is only read, not verified: it came from the session
 * cookie the server itself sealed, and the answer decides nothing but whether the menu shows "Administração". The API
 * checks the signature and the role again on every /admin call.
 */
export function rolesOf(accessToken: string | undefined): string[] {
  const payload = accessToken?.split(".")[1];
  if (!payload) return [];
  try {
    const roles = (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { roles?: unknown }).roles;
    return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === "string") : [];
  } catch {
    return [];
  }
}

export const hasAdminRole = (accessToken: string | undefined) => rolesOf(accessToken).includes(ADMIN_ROLE);

/** Whether the signed-in person carries the admin role: for the menu only, never a decision about data. */
export async function isAdmin(): Promise<boolean> {
  return hasAdminRole((await currentTokens().catch(() => null))?.accessToken);
}
