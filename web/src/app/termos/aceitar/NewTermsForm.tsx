"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { acceptNewTermsAction, type FormState } from "@/server/account-actions";
import { SubmitButton } from "../../login/SubmitButton";

const linkClasses = "font-semibold text-accent-text underline underline-offset-2";

/** The acceptance of the new terms: the same checkbox as "Criar conta". */
export function NewTermsForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action] = useActionState<FormState, FormData>(acceptNewTermsAction, {});
  return (
    <form action={action} className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <Checkbox name="terms" required className="rounded-2xl bg-surface-muted px-4 py-3.5 text-[14px] leading-relaxed text-ink">
        Li e aceito os{" "}
        <Link href="/termos" target="_blank" className={linkClasses}>
          Termos de uso
        </Link>{" "}
        e a{" "}
        <Link href="/privacidade" target="_blank" className={linkClasses}>
          Política de privacidade
        </Link>{" "}
        atualizados.
      </Checkbox>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
      <SubmitButton variant="primary" className="w-full">
        Aceitar e continuar
      </SubmitButton>
    </form>
  );
}
