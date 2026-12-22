import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInWithGoogle } from "@/server/auth-actions";
import { googleSignInAvailable, safeCallbackUrl } from "@/server/auth-mode";
import { requireUser, UnauthorizedError } from "@/server/session";
import { emailSignInAvailable } from "@/server/tenancy/sign-in-email";
import { AuthFrame } from "./AuthFrame";
import { EmailLinkForm } from "./EmailLinkForm";
import { SubmitButton } from "./SubmitButton";

export const metadata: Metadata = { title: "Entrar" };

/** Auth.js error codes (?error=...) shown on this page. */
const ERRORS: Record<string, string> = {
  AccessDenied: "Este e-mail ainda não tem acesso ao Plannu.",
  Configuration: "O login não está configurado no servidor.",
  Verification: "Este link de acesso expirou ou já foi usado. Peça um novo.",
  TooMany: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Signed in already (and done with "Criar conta"): go on; anything else shows the login. */
async function signedIn() {
  try {
    await requireUser();
    return true;
  } catch (err) {
    if (err instanceof UnauthorizedError) return err.reason === "terms" ? "terms" : false;
    throw err;
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);
  const state = await signedIn();
  if (state === true) redirect(callbackUrl);
  if (state === "terms") redirect(`/criar-conta?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  const code = typeof params.error === "string" ? params.error : null;
  const error = code ? (ERRORS[code] ?? "Não foi possível entrar. Tente de novo.") : null;
  const deleted = params.conta === "excluida";
  // Auth.js sends here after e-mailing a link when the form ran without JavaScript.
  const linkSent = params.type === "email";
  const withEmail = emailSignInAvailable();
  const withGoogle = googleSignInAvailable();

  return (
    <AuthFrame>
      <h2 className="text-[24px] font-semibold tracking-tight text-ink">Entrar</h2>
      <p className="mt-1.5 text-[14.5px] text-ink-muted">{withGoogle && withEmail ? "Use sua conta Google ou receba um link de acesso por e-mail." : withGoogle ? "Use sua conta Google." : "Receba um link de acesso no seu e-mail."}</p>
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
      {withGoogle ? (
        <form action={signInWithGoogle} className="mt-7">
          <input type="hidden" name="callbackUrl" value={callbackUrl} />
          <SubmitButton className="w-full">
            <GoogleIcon />
            Entrar com Google
          </SubmitButton>
        </form>
      ) : null}
      {withEmail ? (
        <>
          {withGoogle ? (
            <div className="my-6 flex items-center gap-3 text-[13px] text-ink-subtle" aria-hidden="true">
              <span className="h-px flex-1 bg-line" />
              ou
              <span className="h-px flex-1 bg-line" />
            </div>
          ) : (
            <div className="mt-7" />
          )}
          <EmailLinkForm callbackUrl={callbackUrl} initial={linkSent ? { status: "sent", email: "o endereço informado" } : undefined} />
        </>
      ) : null}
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
