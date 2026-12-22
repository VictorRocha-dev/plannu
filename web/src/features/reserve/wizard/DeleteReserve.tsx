import { useState, useTransition } from "react";
import { TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { deleteReserveAction } from "@/server/api/reserve-actions";

/** "Excluir reserva" and its confirmation. */
export function DeleteReserve({ disabled, onDeleted, onError }: { disabled: boolean; onDeleted: () => void; onError: (message: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  const remove = () =>
    start(async () => {
      const r = await deleteReserveAction();
      setAsking(false);
      if (!r.ok) return onError(r.error);
      notify.success("Reserva excluída.");
      onDeleted();
    });

  return (
    <div className="border-t border-line pt-5">
      <Button variant="dangerOutline" icon={TrashIcon} disabled={disabled} onClick={() => setAsking(true)}>
        Excluir reserva
      </Button>
      <Dialog writes
        open={asking}
        alert
        onClose={() => setAsking(false)}
        size="sm"
        tone="danger"
        icon={TrashIcon}
        title="Excluir a reserva?"
        description="O dinheiro e os lançamentos continuam nas contas, sem nenhuma mudança. Só a meta, as etapas e o plano são apagados."
        footer={
          <>
            <Button onClick={() => setAsking(false)}>Cancelar</Button>
            <Button variant="danger" loading={pending} onClick={remove}>
              Excluir
            </Button>
          </>
        }
      />
    </div>
  );
}
