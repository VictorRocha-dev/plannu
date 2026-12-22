"use client";

import { useActionState, useState } from "react";
import { MailIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { requestEmailLink, type EmailLinkState } from "@/server/auth-actions";
import { SubmitButton } from "./SubmitButton";

/** "Receber link de acesso", then "Confira seu e-mail" with the address the link went to. */
export function EmailLinkForm({ callbackUrl, initial }: { callbackUrl: string; initial?: EmailLinkState }) {
  const [state, action] = useActionState<EmailLinkState, FormData>(requestEmailLink, initial ?? { status: "idle" });
  const [editing, setEditing] = useState(false);

  if (state.status === "sent" && !editing) {
    return (
      <div role="status" className="rounded-2xl bg-surface-muted px-5 py-5">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent-text">
          <MailIcon variant="bold" className="size-6" />
        </span>
        <h3 className="mt-4 text-[17px] font-semibold tracking-tight text-ink">Confira seu e-mail</h3>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-muted">
          Enviamos um link de acesso para <strong className="font-semibold break-all text-ink">{state.email}</strong>. Ele vale por 24 horas e só funciona uma vez.
        </p>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-subtle">Não chegou? Veja a caixa de spam ou peça outro link.</p>
        <Button variant="ghost" size="sm" className="mt-3 -ml-3.5" onClick={() => setEditing(true)}>
          Usar outro e-mail
        </Button>
      </div>
    );
  }

  return (
    <form
      action={(form) => {
        setEditing(false);
        action(form);
      }}
      className="flex flex-col gap-3"
      noValidate
    >
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="voce@exemplo.com"
        defaultValue={state.email ?? ""}
        error={state.status === "error" ? state.error : null}
        required
        maxLength={254}
      />
      <SubmitButton variant="primary" className="w-full">
        Receber link de acesso
      </SubmitButton>
    </form>
  );
}
