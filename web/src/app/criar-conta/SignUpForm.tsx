"use client";

import Link from "next/link";
import { useActionState } from "react";
import { TextField } from "@/components/ui/Field";
import { completeSignUpAction, type FormState } from "@/server/account-actions";
import { SubmitButton } from "../login/SubmitButton";

const linkClasses = "font-semibold text-accent-text underline underline-offset-2";

/** The name and the acceptance of the terms, recorded with their version. */
export function SignUpForm({ defaultName, email, callbackUrl }: { defaultName: string; email: string; callbackUrl: string }) {
  const [state, action] = useActionState<FormState, FormData>(completeSignUpAction, {});
  return (
    <form action={action} className="mt-7 flex flex-col gap-5">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <TextField label="Seu nome" name="name" autoComplete="name" defaultValue={defaultName} maxLength={80} required hint={`Conta de ${email}`} />
      <label className="flex items-start gap-3 rounded-2xl bg-surface-muted px-4 py-3.5 text-[14px] leading-relaxed text-ink">
        <input type="checkbox" name="terms" required className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" />
        <span>
          Li e aceito os{" "}
          <Link href="/termos" target="_blank" className={linkClasses}>
            Termos de uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" target="_blank" className={linkClasses}>
            Política de privacidade
          </Link>
          .
        </span>
      </label>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
      <SubmitButton variant="primary" className="w-full">
        Criar conta
      </SubmitButton>
    </form>
  );
}
