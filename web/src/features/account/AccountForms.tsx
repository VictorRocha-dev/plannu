"use client";

import { useActionState, useState } from "react";
import { TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { DELETE_CONFIRMATION } from "@/domain/account";
import { deleteAccountAction, renameAccountAction, type FormState } from "@/server/account-actions";
import { SubmitButton } from "@/app/login/SubmitButton";

/** The name shown in the app; the e-mail comes from the sign-in and does not change here. */
export function NameForm({ name }: { name: string }) {
  const [state, action] = useActionState<FormState, FormData>(renameAccountAction, {});
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <TextField label="Nome" name="name" autoComplete="name" defaultValue={name} maxLength={80} required className="sm:max-w-sm sm:flex-1" error={state.error ?? null} hint={state.ok ? "Nome salvo." : undefined} />
      <SubmitButton variant="secondary" className="sm:mb-[22px]">
        Salvar nome
      </SubmitButton>
    </form>
  );
}

/** "Excluir minha conta": the button only opens the confirmation, which asks to type the word. */
export function DeleteAccountForm() {
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, {});
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  if (!open) {
    return (
      <Button variant="dangerOutline" icon={TrashIcon} onClick={() => setOpen(true)}>
        Excluir minha conta
      </Button>
    );
  }
  const confirmed = typed.trim().toUpperCase() === DELETE_CONFIRMATION;
  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border border-danger/30 bg-danger-soft/40 p-4 sm:p-5">
      <p className="text-[14.5px] leading-relaxed text-ink">
        Isso apaga <strong className="font-semibold">todos os seus lançamentos, contas, cartões, anexos e configurações</strong>, e não pode ser desfeito. Exporte seus dados antes, se quiser guardá-los.
      </p>
      <TextField
        label={`Digite ${DELETE_CONFIRMATION} para confirmar`}
        name="confirm"
        autoComplete="off"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        error={state.error ?? null}
        className="sm:max-w-sm"
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="danger" className={confirmed ? undefined : "pointer-events-none opacity-50"}>
          <TrashIcon aria-hidden="true" className="size-5" />
          Excluir definitivamente
        </SubmitButton>
        <Button
          variant="ghost"
          size="lg"
          onClick={() => {
            setOpen(false);
            setTyped("");
          }}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
