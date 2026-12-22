import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/server/auth-actions";
import { safeCallbackUrl } from "@/server/auth-mode";
import { isDemoSession } from "@/server/demo-session";
import { pageFor, requireUser, UnauthorizedError } from "@/server/session";
import { AuthFrame } from "./AuthFrame";
import { SubmitButton } from "./SubmitButton";

export const metadata: Metadata = { title: "Entrar" };

/** Auth.js error codes (?error=...) shown on this page. */
const ERRORS: Record<string, string> = {
  AccessDenied: "Este e-mail ainda não tem acesso ao Plannu.",
  Configuration: "O login não está configurado no servidor.",
  Verification: "Este link de acesso expirou ou já foi usado. Peça um novo.",
  Demo: "Não foi possível abrir a demo agora. Tente de novo em instantes.",
  TooMany: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
};

/**
 * Signed in already (and done with "Criar conta"): go on; anything else shows the login. A demo visit is nobody's account:
 * whoever closed the demo without leaving it and clicks "Entrar" wants their own.
 */
async function signedIn() {
  if (await isDemoSession()) return false;
  try {
    await requireUser();
    return true;
  } catch (err) {
    if (err instanceof UnauthorizedError) return err.reason === "signed-out" ? false : pageFor(err.reason);
    throw err;
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);
  const state = await signedIn();
  if (state === true) redirect(callbackUrl);
  if (typeof state === "string") redirect(state === "/criar-conta" || state === "/termos/aceitar" ? `${state}?callbackUrl=${encodeURIComponent(callbackUrl)}` : state);
  const code = typeof params.error === "string" ? params.error : null;
  const deleted = params.conta === "excluida";
  // Nothing to tell: straight to Keycloak, which offers Google or a link by e-mail. After an error or a deletion the page
  // stays, so the message is read and a login that fails does not loop.
  if (!code && !deleted) redirect(`/login/start?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  const error = code ? (ERRORS[code] ?? "Não foi possível entrar. Tente de novo.") : null;

  return (
    <AuthFrame>
      <h2 className="text-[24px] font-semibold tracking-tight text-ink">Entrar</h2>
      <p className="mt-1.5 text-[14.5px] text-ink-muted">Use sua conta Google ou receba um link de acesso por e-mail.</p>
      {error ? (
        <p role="alert" className="mt-5 rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
          {error}
        </p>
      ) : null}
      {deleted ? (
        <p role="status" className="mt-5 rounded-xl bg-surface-muted px-4 py-3 text-[14px] font-medium text-ink">
          Sua conta e seus dados foram excluídos.
        </p>
      ) : null}
      <form action={signInAction} className="mt-7">
        <input type="hidden" name="callbackUrl" value={callbackUrl} />
        <SubmitButton variant="primary" className="w-full">
          Entrar
        </SubmitButton>
      </form>
      <p className="mt-7 text-[12.5px] leading-relaxed text-ink-subtle">
        Ao continuar, você concorda com os{" "}
        <Link href="/termos" className="font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
          Termos de uso
        </Link>{" "}
        e com a{" "}
        <Link href="/privacidade" className="font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
          Política de privacidade
        </Link>
        .
      </p>
    </AuthFrame>
  );
}
