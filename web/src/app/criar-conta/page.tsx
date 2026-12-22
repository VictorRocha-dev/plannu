import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOutAction } from "@/server/auth-actions";
import { safeCallbackUrl } from "@/server/auth-mode";
import { currentAccount, pageUser } from "@/server/session";
import { CenteredCard } from "@/components/layout/CenteredCard";
import { SignUpForm } from "./SignUpForm";

export const metadata: Metadata = { title: "Criar conta" };

/** First sign-in: the name and the acceptance of the Termos de uso and the Política de privacidade. */
export default async function CreateAccountPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const callbackUrl = safeCallbackUrl((await searchParams).callbackUrl);
  await pageUser({ pendingTerms: true });
  const account = await currentAccount();
  if (account.termsAccepted) redirect(callbackUrl);
  // Accepted older terms before: only the change is asked, not a new sign-up.
  if (account.acceptedTermsBefore) redirect(`/termos/aceitar?callbackUrl=${encodeURIComponent(callbackUrl)}`);

  return (
    <CenteredCard>
      <h2 className="text-[24px] font-semibold tracking-tight text-ink">Criar conta</h2>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-muted">Falta pouco. Confirme como quer ser chamado e aceite os termos para começar.</p>
      <SignUpForm defaultName={account.name?.includes("@") ? "" : (account.name ?? "")} email={account.email} callbackUrl={callbackUrl} />
      <form action={signOutAction} className="mt-5 text-center">
        <button type="submit" className="text-[13.5px] font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
          Entrar com outra conta
        </button>
      </form>
    </CenteredCard>
  );
}
