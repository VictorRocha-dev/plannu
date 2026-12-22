"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { CircleAlertIcon, UserIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { brDate } from "@/domain/dates";
import { grantAccessAction, revokeGrantAction } from "@/server/api/admin-actions";
import type { Grant } from "@/server/api/admin";
import { Panel } from "./ui";

/** Free access by e-mail: a short form, and the list of who has it, with a confirmation before taking it back. Works on a phone. */
export function GrantsSection({ grants }: { grants: Grant[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Grant | null>(null);
  const [saving, save] = useTransition();
  const [removing, remove] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setWarning(null);
    save(async () => {
      const r = await grantAccessAction({ email, note, endsOn });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      if (r.data.payingToo) setWarning(`${r.data.email} já paga uma assinatura. O acesso gratuito vale, mas a cobrança continua até ela ser cancelada.`);
      notify.success("Acesso liberado.");
      setEmail("");
      setNote("");
      setEndsOn("");
      router.refresh();
    });
  };

  const confirmRevoke = () => {
    if (!revoking) return;
    remove(async () => {
      const r = await revokeGrantAction(revoking.id);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      notify.success("Acesso retirado.");
      setRevoking(null);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-5">
      <Panel id="grant-new" title="Liberar acesso">
        <p className="mb-4 max-w-2xl text-[14px] text-ink-muted">A pessoa entra com esse e-mail, por Google ou por link no e-mail, e usa tudo de graça.</p>
        <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2">
          <TextField label="E-mail da pessoa" type="email" name="email" autoComplete="off" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={saving} className="sm:col-span-2" />
          <TextField label="Anotação (opcional)" name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} disabled={saving} hint="Só você vê. Por exemplo, quem é a pessoa." />
          <TextField label="Vale até (opcional)" type="date" name="endsOn" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} disabled={saving} hint="Em branco, vale sem data para acabar." />
          {error ? (
            <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-medium text-danger sm:col-span-2">
              {error}
            </p>
          ) : null}
          {warning ? (
            <p role="status" className="flex items-start gap-2 rounded-2xl bg-signal-soft px-4 py-3 text-[14px] text-signal-text sm:col-span-2">
              <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              {warning}
            </p>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" loading={saving} className="max-sm:w-full">
              Liberar acesso
            </Button>
          </div>
        </form>
      </Panel>

      <Panel id="grant-list" title="Quem tem acesso" note={grants.length ? `${grants.length} ${grants.length === 1 ? "pessoa" : "pessoas"}` : undefined}>
        {grants.length === 0 ? (
          <EmptyState compact icon={UserIcon} title="Ninguém ainda" description="Os acessos que você liberar aparecem aqui." />
        ) : (
          <ul className="divide-y divide-line">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-ink">{g.email}</p>
                  <p className="text-[13px] text-ink-muted">
                    {g.note ? `${g.note} · ` : ""}
                    {g.endsOn ? `Até ${brDate(g.endsOn)}` : "Sem data para acabar"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Tag tone={g.inUse ? "accent" : "neutral"}>{g.inUse ? "Já entrou" : "Ainda não entrou"}</Tag>
                  <Button variant="dangerOutline" size="sm" onClick={() => setRevoking(g)} aria-label={`Retirar o acesso de ${g.email}`}>
                    Retirar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog
        open={revoking !== null}
        alert
        onClose={removing ? () => undefined : () => setRevoking(null)}
        size="sm"
        tone="danger"
        icon={CircleAlertIcon}
        title="Retirar o acesso?"
        description={revoking ? `${revoking.email} deixa de usar de graça. Os dados continuam lá, mas só para leitura até pagar.` : undefined}
        footer={
          <>
            <Button onClick={() => setRevoking(null)} disabled={removing}>
              Manter
            </Button>
            <Button variant="danger" loading={removing} onClick={confirmRevoke}>
              Retirar acesso
            </Button>
          </>
        }
      />
    </div>
  );
}
