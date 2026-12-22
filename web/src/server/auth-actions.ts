"use server";

import { redirect } from "next/navigation";
import { authBypassed, safeCallbackUrl } from "./auth-mode";
import { endKeycloakSession, startKeycloakSignIn } from "./keycloak-session";

/** "Entrar": goes to Keycloak and back to the page that asked for the login (same-site paths only). */
export async function signInAction(formData: FormData) {
  await startKeycloakSignIn(safeCallbackUrl(formData.get("callbackUrl")?.toString()), formData.get("idp")?.toString());
}

/** "Sair": ends the session (and Keycloak's) and returns to the login page. Without auth (local use) there is nothing to end. */
export async function signOutAction() {
  if (authBypassed()) redirect("/");
  await endKeycloakSession("/login");
}
