import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signIn, signOut } from "@/auth";
import { endSessionUrl, keycloakIssuer } from "./auth-keycloak";
import { authBypassed } from "./auth-mode";
import { allow, clientAddress } from "./rate-limit";
import { currentTokens } from "./session-token";

/** Where this app lives (AUTH_URL), used to come back from Keycloak's logout. */
const appOrigin = () => new URL(process.env.AUTH_URL?.trim() || "http://localhost:5175").origin;

/** Starts the Keycloak login (its page offers Google or a link by e-mail), coming back to `to`. `idp: "google"` skips Keycloak's choice (kc_idp_hint). Never returns. */
export async function startKeycloakSignIn(to: string, idp?: string | null): Promise<never> {
  if (authBypassed()) redirect(to);
  if (!allow("login", [clientAddress(await headers())])) redirect("/login?error=TooMany");
  // A demo visit left open ends here, so giving up on the login does not bring the example account back.
  if ((await auth())?.demo) await signOut({ redirect: false });
  await signIn("keycloak", { redirectTo: to }, idp === "google" ? { kc_idp_hint: "google" } : undefined);
  return redirect(to);
}

/**
 * Ends the session here and in Keycloak (RP-initiated logout: id_token_hint and post_logout_redirect_uri), which then sends
 * the browser to `to`. Without Keycloak configured it only ends the local session. Never returns.
 */
export async function endKeycloakSession(to: string): Promise<never> {
  const idToken = (await currentTokens({ refresh: false }))?.idToken;
  await signOut({ redirect: false });
  const issuer = keycloakIssuer();
  if (!issuer) redirect(to);
  redirect(endSessionUrl({ issuer, clientId: process.env.AUTH_KEYCLOAK_ID ?? "", idToken, postLogoutRedirectUri: new URL(to, appOrigin()).toString() }));
}
