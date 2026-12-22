import { useState, useTransition } from "react";
import { TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { notify } from "@/components/ui/Toaster";
import { deleteBudgetAction } from "@/server/api/budget-actions";

/** "Excluir orçamento" and its confirmation. */
export function DeleteBudget({ disabled, onDeleted, onError }: { disabled: boolean; onDeleted: () => void; onError: (message: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  const remove = () =>
    start(async () => {
      const r = await deleteBudgetAction().catch(() => ({ ok: false as const, error: "Não foi possível excluir. Confira a conexão e tente de novo." }));
      setAsking(false);
      if (!r.ok) return onError(r.error);
      notify.success("Orçamento excluído.");
      onDeleted();
    });

  return (
    <div className="border-t border-line pt-5">
      <Button variant="dangerOutline" icon={TrashIcon} disabled={disabled} onClick={() => setAsking(true)}>
        Excluir orçamento
      </Button>
      <Dialog writes
        open={asking}
        alert
        onClose={() => setAsking(false)}
        size="sm"
        tone="danger"
        icon={TrashIcon}
        title="Excluir o orçamento?"
        description="Seus lançamentos continuam no app. Só são apagadas as partes, os valores e a parte escolhida em cada gasto."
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
