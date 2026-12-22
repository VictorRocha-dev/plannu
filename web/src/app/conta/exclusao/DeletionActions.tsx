"use client";

import { withBase } from "@/config/app-base";
import { useActionState } from "react";
import { DownloadIcon, LogOutIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { restoreAccountAction } from "@/server/account-actions";
import { signOutAction } from "@/server/auth-actions";
import { SubmitButton } from "../../login/SubmitButton";

/** "Voltar atrás", the two downloads the API still answers while the deletion waits, and "Sair". */
export function DeletionActions() {
  const [state, restore] = useActionState(async () => restoreAccountAction(), {});
  return (
    <div className="mt-7 flex flex-col gap-3">
      <form action={restore}>
        <SubmitButton variant="primary" className="w-full">
          Voltar atrás
        </SubmitButton>
      </form>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <a href={withBase("/api/conta/exportar")} download className={buttonClasses("soft", "md", "w-full")}>
          <DownloadIcon aria-hidden="true" className="size-5" />
          Baixar meus dados
        </a>
        <a href={withBase("/api/export")} download className={buttonClasses("soft", "md", "w-full")}>
          <DownloadIcon aria-hidden="true" className="size-5" />
          Baixar lançamentos
        </a>
      </div>
      <form action={signOutAction} className="text-center">
        <button type="submit" className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
          <LogOutIcon aria-hidden="true" className="size-4" />
          Sair
        </button>
      </form>
    </div>
  );
}
