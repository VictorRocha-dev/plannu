"use server";

import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { authBypassed, safeCallbackUrl } from "./auth-mode";
import { endKeycloakSession, startKeycloakSignIn } from "./keycloak-session";

/** "Entrar": goes to Keycloak and back to the page that asked for the login (same-site paths only). */
export async function signInAction(formData: FormData) {
  await startKeycloakSignIn(safeCallbackUrl(formData.get("callbackUrl")?.toString()), formData.get("idp")?.toString());
}

/** "Sair": ends the session (and Keycloak's) and returns to the login page. Without auth (local use) there is nothing to end. */
export async function signOutAction() {
  if (authBypassed()) redirect("/");
  // The demo has no Keycloak session to end (nobody signed in there): it only ends this visit and goes back to the landing page.
  if ((await auth())?.demo) await leaveDemo("/");
  await endKeycloakSession("/login");
}

/** Ends the demo visit here and goes to `to`. Never returns. */
async function leaveDemo(to: string): Promise<never> {
  await signOut({ redirect: false });
  redirect(to);
}

/** "Criar conta" in the demo: leaves the example account and goes to the sign-up (Keycloak). A signed-in person is not touched. */
export async function createAccountFromDemoAction() {
  if (!(await auth())?.demo) redirect("/login");
  await leaveDemo("/login");
}
