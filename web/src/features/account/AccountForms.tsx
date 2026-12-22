"use client";

import { withBase } from "@/config/app-base";
import { useActionState, useState } from "react";
import { DownloadIcon, TrashIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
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

/** "Excluir minha conta": the button only opens the explanation, which offers the download first and asks to type the word. */
export function DeleteAccountForm({ date }: { date: string }) {
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, {});
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  if (!open) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[14px] leading-relaxed text-ink-muted">A exclusão só acontece depois de 7 dias. Até lá, você pode voltar atrás quando quiser.</p>
        <Button variant="dangerOutline" icon={TrashIcon} onClick={() => setOpen(true)}>
          Excluir minha conta
        </Button>
      </div>
    );
  }
  const confirmed = typed.trim().toUpperCase() === DELETE_CONFIRMATION;
  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border border-danger/30 bg-danger-soft/40 p-4 sm:p-5">
      <div className="space-y-2 text-[14.5px] leading-relaxed text-ink">
        <p>
          Seus lançamentos, contas, cartões, anexos e configurações serão apagados em <strong className="font-semibold">{date}</strong>. Até lá o acesso fica fechado e a assinatura é cancelada, mas você pode voltar atrás
          pela tela de espera.
        </p>
        <p>Depois dessa data não há como recuperar. Baixe uma cópia dos seus dados antes, se quiser guardá-los.</p>
      </div>
      <a href={withBase("/api/conta/exportar")} download className={buttonClasses("soft", "md", "self-start")}>
        <DownloadIcon aria-hidden="true" className="size-5" />
        Baixar meus dados
      </a>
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
          Excluir minha conta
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
