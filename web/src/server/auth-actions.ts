"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { authBypassed, safeCallbackUrl } from "./auth-mode";
import { allow, clientAddress, TOO_MANY } from "./rate-limit";
import { emailSignInAvailable } from "./tenancy/sign-in-email";
import * as v from "./validation";

/** "Entrar com Google": back to the page that asked for the login (same-site paths only). */
export async function signInWithGoogle(formData: FormData) {
  const to = safeCallbackUrl(formData.get("callbackUrl")?.toString());
  if (authBypassed()) redirect(to);
  if (!allow("login", [clientAddress(await headers())])) redirect("/login?error=TooMany");
  await signIn("google", { redirectTo: to });
}

export type EmailLinkState = { status: "idle"; email?: string } | { status: "sent"; email: string } | { status: "error"; email: string; error: string };

/** "Receber link de acesso": e-mails a link that signs in (and creates the account on the first time, as the sign-up mode allows). */
export async function requestEmailLink(_previous: EmailLinkState, formData: FormData): Promise<EmailLinkState> {
  const typed = String(formData.get("email") ?? "").slice(0, 254);
  const parsed = v.email.safeParse(typed);
  if (!parsed.success) return { status: "error", email: typed, error: "Informe um e-mail válido." };
  const email = parsed.data;
  if (!emailSignInAvailable()) return { status: "error", email, error: "O acesso por e-mail não está disponível agora. Use o Google." };
  if (!allow("login", [clientAddress(await headers()), email])) return { status: "error", email, error: TOO_MANY };
  try {
    const answer = await signIn("email", { email, redirectTo: safeCallbackUrl(formData.get("callbackUrl")?.toString()), redirect: false });
    const error = new URL(answer, "http://localhost").searchParams.get("error");
    if (error === "AccessDenied") return { status: "error", email, error: "Este e-mail ainda não tem acesso ao Plannu." };
    if (error) return { status: "error", email, error: "Não foi possível enviar o link. Tente de novo." };
    return { status: "sent", email };
  } catch (err) {
    console.error(err);
    return { status: "error", email, error: "Não foi possível enviar o link. Tente de novo." };
  }
}

/** "Sair": ends the session and returns to the login page. Without auth (local use) there is nothing to end. */
export async function signOutAction() {
  if (authBypassed()) redirect("/");
  await signOut({ redirectTo: "/login" });
}
