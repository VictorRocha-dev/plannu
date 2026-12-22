"use client";

import { useEffect, useState } from "react";
import { InfoIcon } from "@/components/icons";
import { Yel } from "@/components/brand/Yel";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { createAccountFromDemoAction } from "@/server/auth-actions";
import { watchDemoRefusals } from "./refusals";

/** The reminder above the app in the live demo, and the invitation that opens when someone tries to save. */
export function DemoBar({ sourceHref }: { sourceHref: string | null }) {
  const [inviting, setInviting] = useState(false);
  useEffect(() => watchDemoRefusals(() => setInviting(true)), []);

  return (
    <>
      <div role="region" aria-label="Aviso da demonstração" className="sticky top-0 z-30 border-b border-line bg-surface-muted px-4 py-2 sm:px-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-1.5">
          <p className="flex min-w-[15rem] flex-1 items-center gap-2 text-[13.5px] font-medium text-ink">
            <InfoIcon aria-hidden="true" className="size-[18px] shrink-0 text-ink-muted" />
            Você está na demonstração. Nada é salvo.
          </p>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {sourceHref ? (
              <a href={sourceHref} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
                Ver no GitHub<span className="sr-only"> (abre em outra aba)</span>
              </a>
            ) : null}
            <form action={createAccountFromDemoAction}>
              <Button type="submit" variant="soft" size="sm">
                Criar conta
              </Button>
            </form>
          </div>
        </div>
      </div>
      <Invitation open={inviting} onClose={() => setInviting(false)} sourceHref={sourceHref} />
    </>
  );
}

/** What opens instead of an error when the demo is asked to save: the two ways to keep what you do. */
function Invitation({ open, onClose, sourceHref }: { open: boolean; onClose: () => void; sourceHref: string | null }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Isto é uma demonstração"
      description="Aqui nada é salvo. Para guardar o que você faz, escolha um caminho."
      footer={
        <Button onClick={onClose} className="ml-auto">
          Continuar olhando
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Yel pose="wave" size={64} className="self-center" />
        <section className="rounded-2xl border border-line bg-surface-muted p-4">
          <h3 className="text-[15px] font-semibold text-ink">Hospedar no seu servidor</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">O código é aberto. Você instala e os dados ficam com você.</p>
          {sourceHref ? (
            <a href={sourceHref} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "sm", "mt-3")}>
              Ver no GitHub<span className="sr-only"> (abre em outra aba)</span>
            </a>
          ) : null}
        </section>
        <section className="rounded-2xl border border-line bg-surface-muted p-4">
          <h3 className="text-[15px] font-semibold text-ink">Plannu Cloud</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">Sem instalar nada. Crie sua conta e comece agora.</p>
          <form action={createAccountFromDemoAction}>
            <Button type="submit" variant="primary" size="sm" className="mt-3">
              Criar conta
            </Button>
          </form>
        </section>
      </div>
    </Dialog>
  );
}
