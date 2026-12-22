import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CenteredCard } from "@/components/layout/CenteredCard";
import { TERMS_CHANGES, TERMS_UPDATED_AT } from "@/config/legal";
import { signOutAction } from "@/server/auth-actions";
import { safeCallbackUrl } from "@/server/auth-mode";
import { currentAccount, pageUser } from "@/server/session";
import { NewTermsForm } from "./NewTermsForm";

export const metadata: Metadata = { title: "Termos atualizados" };

/** A person who accepted older terms: what changed, and the same checkbox as "Criar conta". */
export default async function NewTermsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const callbackUrl = safeCallbackUrl((await searchParams).callbackUrl);
  await pageUser({ pendingTerms: true });
  const account = await currentAccount();
  if (account.termsAccepted) redirect(callbackUrl);
  // Never accepted anything: that is the first sign-up, not a change.
  if (!account.acceptedTermsBefore) redirect(`/criar-conta?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  return (
    <CenteredCard>
      <h2 className="text-[24px] font-semibold tracking-tight text-ink">Atualizamos nossos termos</h2>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-muted">Os Termos de uso e a Política de privacidade mudaram em {TERMS_UPDATED_AT}. Veja o que é novo e aceite para continuar.</p>
      <ul className="mt-5 space-y-2.5 rounded-2xl bg-surface-muted px-5 py-4 text-[14px] leading-relaxed text-ink">
        {TERMS_CHANGES.map((change) => (
          <li key={change} className="flex gap-2.5">
            <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
            <span>{change}</span>
          </li>
        ))}
      </ul>
      <NewTermsForm callbackUrl={callbackUrl} />
      <form action={signOutAction} className="mt-5 text-center">
        <button type="submit" className="text-[13.5px] font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
          Sair
        </button>
      </form>
    </CenteredCard>
  );
}
