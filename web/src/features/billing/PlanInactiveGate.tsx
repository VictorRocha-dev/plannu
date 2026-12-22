"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { LockIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { WriteAccessContext } from "@/components/ui/WriteAccess";
import { watchRefusals } from "@/features/demo/refusals";
import { SUBSCRIPTION_REQUIRED_MESSAGE } from "./messages";

/**
 * The one place that explains a plan that cannot change anything. It gives `readOnly` to the shared entry points (dialogs marked
 * `writes`, which then open this invitation instead of a form) and keeps watching the answers: if a change still reaches the API
 * and is refused (402), the same invitation opens, wherever the person tried to save. Without it everything works as usual.
 */
export function PlanInactiveGate({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const invite = useCallback(() => setOpen(true), []);
  useEffect(() => (readOnly ? watchRefusals((text) => text.includes(SUBSCRIPTION_REQUIRED_MESSAGE), invite) : undefined), [readOnly, invite]);
  const value = useMemo(() => ({ readOnly, invite }), [readOnly, invite]);
  return (
    <WriteAccessContext.Provider value={value}>
      {children}
      {readOnly ? (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="Seu plano está inativo"
          description="Você continua vendo tudo e pode exportar os seus dados. Para adicionar ou alterar algo, ative o plano de novo."
          icon={LockIcon}
          tone="signal"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Agora não
              </Button>
              <Link href="/assinatura" onClick={() => setOpen(false)} className={buttonClasses("primary")}>
                Ativar plano
              </Link>
            </>
          }
        />
      ) : null}
    </WriteAccessContext.Provider>
  );
}
